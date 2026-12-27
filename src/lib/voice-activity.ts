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
