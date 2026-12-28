// Voice conversation without the browser's speech recognition: the microphone is recorded,
// each spoken sentence is cut out by loudness, and the server turns it into text.
// Used on Android, where Chrome's recognition depends on the phone's Google app and often
// hears nothing, and in browsers that have no speech recognition at all.

// 'noise': sound went on for the whole limit with no pause at all, like music: not speech.
export type DetectorEvent = 'start' | 'end' | 'drop' | 'noise' | null

export interface SpeechDetectorOptions {
  startFrames?: number // loud frames in a row that begin speech
  endMs?: number // quiet time that ends a sentence
  minSpeechMs?: number // shorter sounds (a cough, a tap) are dropped
  maxMs?: number // a sentence is cut here
}

// Decides from the loudness of each audio frame when the visitor starts and stops talking.
// The quiet level of the room is learned as it goes; while the assistant is speaking, the
// visitor must be clearly louder than the assistant's voice coming back from the speaker.
export function createSpeechDetector(options: SpeechDetectorOptions = {}) {
  const startFrames = options.startFrames ?? 2
  const endMs = options.endMs ?? 900
  const minSpeechMs = options.minSpeechMs ?? 350
  const maxMs = options.maxMs ?? 15000
  let floor = 0.008
  let aiLevel = 0 // loudest recent level of the assistant's voice, fading slowly
  let aiSpeaking = false
  let aiMs = 0 // how long the assistant has been talking
  let loudRun = 0
  let inSpeech = false
  let quietMs = 0
  let speechMs = 0
  let totalMs = 0
  let startedDuringAi = false
  let pausedInClip = false // a real speaker pauses between phrases; music does not
  let clipLevel = 0
  let clipSquares = 0
  let clipFrames = 0

  const threshold = () => {
    const base = Math.max(0.018, floor * 3)
    // A phone speaker is close to its mic, so the visitor must be much louder than the AI.
    return aiSpeaking ? Math.max(base * 1.5, aiLevel * 2.2) : base
  }

  return {
    setAiSpeaking(on: boolean) {
      if (on && !aiSpeaking) aiMs = 0
      aiSpeaking = on
      if (!on) aiLevel = 0
    },
    get inSpeech() {
      return inSpeech
    },
    // How loud the visitor is, 0..1, for the globe.
    level(rms: number) {
      return Math.min(1, Math.max(0, (rms - floor * 1.5) * 9))
    },
    push(rms: number, frameMs: number): DetectorEvent {
      const limit = threshold()
      if (!inSpeech) {
        // Learn the room's quiet level, and the level of the assistant's own voice.
        if (aiSpeaking) {
          aiMs += frameMs
          // First learn how loud the assistant sounds before anything counts as the visitor.
          // After that, only sound below "clearly the visitor" updates that level.
          const learning = aiMs < 500
          if (learning || rms <= limit) aiLevel = Math.max(rms, aiLevel * Math.pow(0.7, frameMs / 1000))
          if (learning) {
            loudRun = 0
            return null
          }
        } else floor = rms < floor ? floor * 0.6 + rms * 0.4 : floor * 0.985 + rms * 0.015
        loudRun = rms > limit ? loudRun + 1 : 0
        if (loudRun >= startFrames) {
          inSpeech = true
          startedDuringAi = aiSpeaking
          quietMs = 0
          speechMs = loudRun * frameMs
          totalMs = loudRun * frameMs
          pausedInClip = false
          clipLevel = 0
          clipSquares = 0
          clipFrames = 0
          return 'start'
        }
        return null
      }
      totalMs += frameMs
      if (rms > limit * 0.5) {
        // Only the sounding part counts towards how steady the clip is, not the silence after it.
        clipLevel += rms
        clipSquares += rms * rms
        clipFrames++
      }
      if (rms > limit * 0.75) {
        quietMs = 0
        speechMs += frameMs
      } else {
        quietMs += frameMs
        if (quietMs >= 250) pausedInClip = true
      }
      if (totalMs >= maxMs && !pausedInClip) {
        // Non-stop sound: learn it as the room's level so only a voice above it counts.
        inSpeech = false
        loudRun = 0
        floor = Math.max(floor, (clipLevel / Math.max(1, clipFrames)) * 0.8)
        return 'noise'
      }
      if (quietMs >= endMs || totalMs >= maxMs) {
        inSpeech = false
        loudRun = 0
        // A voice rises and falls with every syllable; music and machines hold a steady level.
        // A long clip that barely varies is noise (measured: a recorded voice 0.38, steady music 0.17).
        if (clipFrames * frameMs >= 1200) {
          const mean = clipLevel / clipFrames
          const spread = Math.sqrt(Math.max(0, clipSquares / clipFrames - mean * mean))
          if (spread / mean < 0.25) {
            floor = Math.max(floor, mean * 0.8)
            return 'noise'
          }
        }
        // Over the AI's voice, only a clear phrase counts.
        return speechMs >= (startedDuringAi ? minSpeechMs * 2 : minSpeechMs) ? 'end' : 'drop'
      }
      return null
    },
  }
}

// 16 kHz mono 16-bit WAV: small, and every speech-to-text service accepts it.
export function encodeWav(samples: Float32Array, inputRate: number, outputRate = 16000): ArrayBuffer {
  const ratio = inputRate / outputRate
  const length = Math.max(0, Math.floor(samples.length / ratio))
  const buffer = new ArrayBuffer(44 + length * 2)
  const view = new DataView(buffer)
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  writeText(0, 'RIFF')
  view.setUint32(4, 36 + length * 2, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, outputRate, true)
  view.setUint32(28, outputRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, length * 2, true)
  for (let i = 0; i < length; i++) {
    // Average the input samples that fall into this output sample (a simple low-pass).
    const start = Math.floor(i * ratio)
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)))
    let sum = 0
    for (let j = start; j < end; j++) sum += samples[j]
    const value = Math.max(-1, Math.min(1, sum / (end - start)))
    view.setInt16(44 + i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true)
  }
  return buffer
}

export function canRecordVoice() {
  if (typeof window === 'undefined') return false
  const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }
  return Boolean(typeof navigator.mediaDevices?.getUserMedia === 'function' && (w.AudioContext || w.webkitAudioContext))
}

export interface VoiceRecorder {
  stop: () => void
  setAiSpeaking: (on: boolean) => void
}

export interface VoiceRecorderEvents {
  onLevel?: (level: number) => void
  onSpeechStart?: () => void
  onSentence: (wav: Blob, durationMs: number) => void
  onNoise?: () => void // a long stretch of sound with no pause (music, a crowd)
}

export async function startVoiceRecorder(events: VoiceRecorderEvents): Promise<VoiceRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  const Context = (w.AudioContext || w.webkitAudioContext) as typeof AudioContext
  const context = new Context()
  if (context.state === 'suspended') await context.resume().catch(() => {})
  const source = context.createMediaStreamSource(stream)
  // Two channels into the processor: the voice as recorded (sent for transcription), and a
  // copy cut to the voice range (about 250-3500 Hz) that decides when someone is talking, so
  // bass and drums from music do not set it off.
  const highPass = context.createBiquadFilter()
  highPass.type = 'highpass'
  highPass.frequency.value = 250
  const lowPass = context.createBiquadFilter()
  lowPass.type = 'lowpass'
  lowPass.frequency.value = 3500
  const merger = context.createChannelMerger(2)
  source.connect(merger, 0, 0)
  source.connect(highPass)
  highPass.connect(lowPass)
  lowPass.connect(merger, 0, 1)
  const processor = context.createScriptProcessor(4096, 2, 1)
  const detector = createSpeechDetector()
  const rate = context.sampleRate
  const frameMs = (4096 / rate) * 1000
  const preRollFrames = Math.ceil(400 / frameMs) // keep the start of the first word
  let recent: Float32Array[] = []
  let sentence: Float32Array[] = []
  let stopped = false

  processor.onaudioprocess = event => {
    if (stopped) return
    const input = event.inputBuffer.getChannelData(0)
    const frame = new Float32Array(input) // the browser reuses its buffer
    const voiceBand = event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : input
    let sum = 0
    for (let i = 0; i < voiceBand.length; i++) sum += voiceBand[i] * voiceBand[i]
    const rms = Math.sqrt(sum / voiceBand.length)
    events.onLevel?.(detector.level(rms))
    const wasInSpeech = detector.inSpeech
    const result = detector.push(rms, frameMs)
    if (result === 'start') {
      sentence = recent.concat([frame])
      recent = []
      events.onSpeechStart?.()
      return
    }
    if (wasInSpeech) sentence.push(frame)
    else {
      recent.push(frame)
      if (recent.length > preRollFrames) recent.shift()
    }
    if (result === 'end') {
      let total = 0
      for (let i = 0; i < sentence.length; i++) total += sentence[i].length
      const all = new Float32Array(total)
      let offset = 0
      for (let i = 0; i < sentence.length; i++) {
        all.set(sentence[i], offset)
        offset += sentence[i].length
      }
      sentence = []
      events.onSentence(new Blob([encodeWav(all, rate)], { type: 'audio/wav' }), (total / rate) * 1000)
    } else if (result === 'drop') {
      sentence = []
    } else if (result === 'noise') {
      sentence = []
      events.onNoise?.()
    }
  }
  merger.connect(processor)
  // Chrome only runs the processor when it is connected to the output; it outputs silence.
  processor.connect(context.destination)

  return {
    setAiSpeaking: on => detector.setAiSpeaking(on),
    stop: () => {
      if (stopped) return
      stopped = true
      processor.onaudioprocess = null
      try {
        source.disconnect()
        highPass.disconnect()
        lowPass.disconnect()
        merger.disconnect()
        processor.disconnect()
      } catch {
        // already disconnected
      }
      stream.getTracks().forEach(track => track.stop())
      void context.close().catch(() => {})
    },
  }
}

// Sends one spoken sentence to the server. Returns the text, '' for noise, or null when
// the service could not be reached.
export async function transcribeSpeech(wav: Blob): Promise<string | null> {
  try {
    const lang = (navigator.language || '').slice(0, 2).toLowerCase()
    const response = await fetch('/api/ai/transcribe', {
      method: 'POST',
      // The language goes in a header so the address matches BotID's protected path exactly.
      headers: { 'Content-Type': 'audio/wav', ...(/^[a-z]{2}$/.test(lang) ? { 'X-Voice-Lang': lang } : {}) },
      body: wav,
    })
    if (!response.ok) return null
    const payload = await response.json()
    return typeof payload?.text === 'string' ? payload.text.trim() : null
  } catch {
    return null
  }
}
