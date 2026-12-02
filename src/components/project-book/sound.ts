/**
 * Page-turn sound: five real recorded page turns in one small MP3 "sprite"
 * (public/sounds/page-turn.mp3, trimmed from a Pixabay / freesound_community recording).
 *
 * Each turn plays one clip at random (never the same one twice in a row) with a slight pitch
 * variation, so repeated turns don't sound mechanical. The file is only downloaded once the visitor
 * turns the sound on. Off by default; the choice is remembered.
 */
import { asset } from '../../lib/asset'

/** [start, duration] of each page turn inside the sprite, in seconds. */
const CLIPS: [number, number][] = [
  [0.13, 0.59], // quick flick
  [0.91, 1.14], // slow, full turn with a flap
  [2.23, 1.18], // crisp turn
  [3.53, 1.24], // rustle and a soft landing
  [4.93, 0.68], // short, firm turn
]

const KEY = 'book-sound'
let ctx: AudioContext | null = null
let buffer: Promise<AudioBuffer | null> | null = null
let last = -1

export function loadSoundPreference(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export function saveSoundPreference(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Storage can be blocked; the setting still applies for this visit.
  }
}

function audio(): AudioContext {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Starts downloading and decoding the sound (once). Call when the sound is switched on. */
export function preloadPageTurn(): Promise<AudioBuffer | null> {
  buffer ??= fetch(asset('sounds/page-turn.mp3'))
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((data) => audio().decodeAudioData(data))
    .catch(() => {
      buffer = null // allow a retry later
      return null
    })
  return buffer
}

export function playPageTurn() {
  try {
    const requested = performance.now()
    void preloadPageTurn().then((buf) => {
      // If the file is still loading, don't play a turn sound long after the page has moved.
      if (!buf || performance.now() - requested > 400) return
      const c = audio()
      let i = Math.floor(Math.random() * CLIPS.length)
      if (i === last) i = (i + 1) % CLIPS.length
      last = i
      const [start, duration] = CLIPS[i]

      const src = c.createBufferSource()
      src.buffer = buf
      src.playbackRate.value = 0.95 + Math.random() * 0.1

      // Short fades so the clip never starts or stops with a click.
      const now = c.currentTime
      const length = duration / src.playbackRate.value
      const gain = c.createGain()
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(0.8, now + 0.008)
      gain.gain.setValueAtTime(0.8, now + Math.max(0.01, length - 0.09))
      gain.gain.linearRampToValueAtTime(0, now + length)

      src.connect(gain).connect(c.destination)
      src.start(now, start, duration)
    })
  } catch {
    // Audio isn't available (or is blocked); turning pages still works silently.
  }
}
