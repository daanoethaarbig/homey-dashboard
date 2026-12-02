/**
 * Sounds generated with WebAudio: no audio files needed. Browsers only allow sound after a first touch/click,
 * so the context is unlocked on the first pointerdown (on a kiosk tablet that happens right away).
 */
let ctx: AudioContext | null = null

function context(): AudioContext | null {
  if (!ctx) {
    try { ctx = new AudioContext() } catch { return null }
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

window.addEventListener('pointerdown', () => { context() }, { once: true, capture: true })

function tone(freq: number, start: number, duration: number, volume = 0.25) {
  const c = context()
  if (!c) return
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0, c.currentTime + start)
  gain.gain.linearRampToValueAtTime(volume, c.currentTime + start + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + duration)
  osc.connect(gain).connect(c.destination)
  osc.start(c.currentTime + start)
  osc.stop(c.currentTime + start + duration + 0.05)
}

/** Ding-dong, for the doorbell pop-up. */
export function playChime() {
  tone(880, 0, 0.6)
  tone(659, 0.45, 0.9)
}

/** Repeating beep for timers and alarms. Returns a stop function. */
export function startAlarmSound(): () => void {
  const beep = () => { tone(988, 0, 0.15, 0.3); tone(988, 0.25, 0.15, 0.3); tone(988, 0.5, 0.15, 0.3) }
  beep()
  const id = window.setInterval(beep, 1500)
  return () => window.clearInterval(id)
}
