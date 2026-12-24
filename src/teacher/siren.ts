/** Rises and falls per second. The red flashing in teacher.css (--beat) keeps the same rhythm. */
const BEATS = 1.6

let context: AudioContext | undefined

/** Browsers allow sound only after a click, so this runs when the points button is pressed. */
export function prepareSiren(): void {
  context ??= new AudioContext()
  void context.resume()
}

export function startSiren(): () => void {
  prepareSiren()
  const ctx = context!
  const tone = ctx.createOscillator(), sweep = ctx.createOscillator(), depth = ctx.createGain(), volume = ctx.createGain()
  tone.type = 'square'
  tone.frequency.value = 950
  sweep.frequency.value = BEATS
  depth.gain.value = 350
  volume.gain.value = 0.35
  sweep.connect(depth).connect(tone.frequency)
  tone.connect(volume).connect(ctx.destination)
  tone.start()
  sweep.start()
  return () => { tone.stop(); sweep.stop(); volume.disconnect() }
}
