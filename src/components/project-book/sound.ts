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
  return ctx
}

/**
 * Phones keep audio locked until it is started directly inside a tap, so call this synchronously from
 * one. It is cheap, and safe to call again: iPhones also re-lock audio after a call or an app switch.
 */
export function unlockSound() {
  try {
    // iPhones otherwise treat web audio as a ringtone and mute it with the silent switch.
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session && session.type !== 'playback') session.type = 'playback'
    const c = audio()
    if (c.state === 'running') return
    void c.resume().catch(() => {})
    // Older iPhones unlock only when a sound actually starts during the tap: play one silent sample.
    const silent = c.createBufferSource()
    silent.buffer = c.createBuffer(1, 1, 22050)
    silent.connect(c.destination)
    silent.start()
  } catch {
    // Audio isn't available; the book still works silently.
  }
}

/** Starts downloading and decoding the sound (once). Call when the sound is switched on. */
export function preloadPageTurn(): Promise<AudioBuffer | null> {
  buffer ??= fetch(asset('sounds/page-turn.mp3'))
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    // Decoded offline, so loading the file never needs the (possibly still locked) audio output.
    .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
    .catch(() => {
      buffer = null // allow a retry later
      return null
    })
  return buffer
}

/** `patience`: how long (ms) a turn may wait for the file or the unlock before its sound is skipped. */
export function playPageTurn(patience = 500) {
  const requested = performance.now()
  unlockSound()
  void preloadPageTurn()
    .then(async (buf) => {
      if (!buf) return
      const c = audio()
      // A locked context's resume() can stay pending until the next tap; the age check below drops it.
      if (c.state !== 'running') await c.resume()
      if (performance.now() - requested > patience) return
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
    .catch(() => {}) // blocked audio: pages still turn, silently
}
