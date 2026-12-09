import { describe, expect, it } from 'vitest'
import { playSource } from './cameras'

describe('playSource', () => {
  it('plays the _mjpeg companion stream when MJPEG is needed and it exists', () => {
    expect(playSource('deurcamera', ['deurcamera', 'deurcamera_mjpeg'], true))
      .toEqual({ src: 'deurcamera_mjpeg', mode: 'mjpeg' })
  })
  it('keeps the normal stream and modes without a companion stream', () => {
    expect(playSource('deurcamera', ['deurcamera'], true))
      .toEqual({ src: 'deurcamera', mode: 'webrtc,mse,hls,mjpeg' })
  })
  it('ignores the companion stream on devices that autoplay video', () => {
    expect(playSource('deurcamera', ['deurcamera', 'deurcamera_mjpeg'], false))
      .toEqual({ src: 'deurcamera', mode: 'webrtc,mse,hls,mjpeg' })
  })
})
