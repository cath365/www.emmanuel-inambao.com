// Shared, mutable voice state read every animation frame by the reactive skill
// globe. Kept outside React so audio updates (60 times a second) never cause
// re-renders.
//   listening: `level` is the visitor's microphone loudness (0..1)
//   speaking:  the AI voice; `kick` jumps on each spoken word and fades
//   thinking:  waiting for the AI's answer
export type VoiceMode = 'idle' | 'listening' | 'thinking' | 'speaking'

export const voiceActivity: { mode: VoiceMode; level: number; kick: number } = {
  mode: 'idle',
  level: 0,
  kick: 0,
}

/** Measures microphone loudness into voiceActivity.level. Returns a stop function. */
export async function startMicLevel(): Promise<() => void> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return () => {}
  let stream: MediaStream | null = null
  let context: AudioContext | null = null
  let frame = 0
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) throw new Error('no audio context')
    context = new AudioCtx()
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    context.createMediaStreamSource(stream).connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    const tick = () => {
      analyser.getByteTimeDomainData(samples)
      let sum = 0
      for (let i = 0; i < samples.length; i++) {
        const v = (samples[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / samples.length)
      // Speech is roughly 0.02..0.25 RMS; map it onto 0..1 and smooth it.
      const target = Math.min(1, Math.max(0, (rms - 0.015) * 5))
      voiceActivity.level += (target - voiceActivity.level) * 0.35
      frame = requestAnimationFrame(tick)
    }
    tick()
  } catch {
    // No permission or no audio API: the globe falls back to a gentle pulse.
  }
  return () => {
    cancelAnimationFrame(frame)
    stream?.getTracks().forEach(track => track.stop())
    void context?.close().catch(() => {})
    voiceActivity.level = 0
  }
}

// --- Voice conversation ("agent") helpers
// Voice chat ends itself after this long without the visitor speaking.
export const AGENT_IDLE_MS = 60000
// Short commands that only silence the assistant; they are not sent as questions.
export const STOP_COMMAND = /^(ok(ay)? )?(stop|wait|hold on|pause|be quiet|quiet|shush|stop talking)[.!]?$/i

export function voiceWords(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean)
}

// True when what the microphone heard is most likely the assistant's own voice coming
// back from the speakers: its words appear, in order, in what is being read aloud.
export function isEchoOf(heard: string, spoken: string) {
  const h = voiceWords(heard)
  if (!h.length) return true
  const s = ' ' + voiceWords(spoken).join(' ') + ' '
  if (h.length < 3) return h.every(word => s.includes(' ' + word + ' '))
  let hits = 0
  for (let i = 0; i + 2 < h.length; i++) if (s.includes(' ' + h.slice(i, i + 3).join(' ') + ' ')) hits++
  return hits / (h.length - 2) >= 0.5
}

// Languages Chrome's speech service accepts reliably; other English variants (such as en-ZM)
// fall back to US English.
const RECOGNITION_LANGUAGES = ['en-US', 'en-GB', 'en-AU', 'en-CA', 'en-IN', 'en-IE', 'en-NZ', 'en-ZA', 'en-KE', 'en-NG', 'en-PH']
export function recognitionLanguage(preferred = typeof navigator === 'undefined' ? '' : navigator.language || '') {
  const match = RECOGNITION_LANGUAGES.find(code => code.toLowerCase() === preferred.toLowerCase())
  return match || 'en-US'
}

export function isPhone() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || androidInDesktopMode()
}

// iPhone and iPad only let speech play after a tap; other browsers need no unlock.
export function isIOS() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

// Joins recognition results into one sentence. Chrome on Android repeats earlier words in
// each new result ("what", "what can", "what can he build"), so a result that already
// contains the text so far replaces it instead of being added to it.
export function joinTranscripts(parts: string[]) {
  let text = ''
  for (const part of parts) {
    const piece = part.trim()
    if (!piece) continue
    const p = piece.toLowerCase()
    const t = text.toLowerCase()
    if (text && (p === t || p.startsWith(t + ' '))) text = piece
    else if (text && t.endsWith(' ' + p)) continue
    else text = text ? text + ' ' + piece : piece
  }
  return text
}

// Chrome's "Desktop site" mode on Android reports a Linux computer; a touch screen on Linux
// (that is not a Chromebook) gives it away.
function androidInDesktopMode() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /Linux/.test(ua) && !/CrOS|Android/.test(ua) && navigator.maxTouchPoints > 1
}

export function isAndroid() {
  if (typeof navigator === 'undefined') return false
  const hints = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
  return /Android/i.test(navigator.userAgent || '') || hints?.platform === 'Android' || androidInDesktopMode()
}

// Whisper sometimes "hears" these in silence or background noise.
const NOISE_ONLY = /^(thanks? (you )?for watching[.!]?|thank you[.!]?|you[.!]?|bye[.!]?|\.+|…|♪+|subtitles? by .*)$/i
// What Whisper writes for music, singing and background sounds.
const MUSIC_MARKS = /♪|♫|[[(][^\])]*\b(music|singing|song|applause|laughter|noise|background|instrumental|inaudible)\b[^\])]*[\])]/i

// Whisper sometimes loops on noise ("the information and the information and the
// information"): a three-word run that comes back three times is not speech.
export function looksLikeNoise(text: string) {
  if (NOISE_ONLY.test(text) || MUSIC_MARKS.test(text)) return true
  const words = text.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean)
  const counts: Record<string, number> = {}
  for (let i = 0; i + 2 < words.length; i++) {
    const key = words.slice(i, i + 3).join(' ')
    counts[key] = (counts[key] || 0) + 1
    if (counts[key] >= 3) return true
  }
  // Over music Whisper makes up sentences around one word ("ESP32 is a production of
  // ESP32"): a word that is a third of a short text, or comes back three times, is not speech.
  const seen: Record<string, number> = {}
  for (const word of words) {
    if (word.length < 3 || COMMON_WORDS.has(word)) continue
    seen[word] = (seen[word] || 0) + 1
    if (seen[word] >= 3 || (words.length <= 12 && seen[word] >= 2 && seen[word] / words.length >= 0.3)) return true
  }
  return false
}

const COMMON_WORDS = new Set(['the', 'and', 'you', 'are', 'for', 'that', 'this', 'what', 'can', 'how', 'with', 'his', 'him', 'does', 'have', 'yes', 'not', 'very', 'much', 'really', 'okay', 'please', 'hello', 'thank', 'thanks'])

type Segment = { text?: unknown; no_speech_prob?: unknown; avg_logprob?: unknown }

// Whisper rates each part of the clip: a part it thinks is not speech (music, a crowd,
// traffic) and is unsure of the words is left out, so background songs are not answered.
export function spokenText(payload: { text?: unknown; segments?: unknown }) {
  if (!Array.isArray(payload?.segments) || !payload.segments.length) return typeof payload?.text === 'string' ? payload.text.trim() : ''
  return (payload.segments as Segment[])
    .filter(segment => {
      const noSpeech = typeof segment.no_speech_prob === 'number' ? segment.no_speech_prob : 0
      const confidence = typeof segment.avg_logprob === 'number' ? segment.avg_logprob : 0
      return !(noSpeech > 0.6 && confidence < -0.5) && noSpeech < 0.9
    })
    .map(segment => (typeof segment.text === 'string' ? segment.text : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}
