import { create } from 'zustand'
import { api } from '../api/rest'

export interface CamerasInfo { configured: boolean; baseUrl: string | null; streams: string[]; error: string | null }

/** go2rtc address + stream list, loaded once per app start (or on demand from the editor). */
export const useCameras = create<{ info: CamerasInfo | null; load: (force?: boolean) => Promise<void> }>((set, get) => ({
  info: null,
  load: async (force) => {
    if (get().info && !force) return
    try {
      set({ info: await api.cameras() })
    } catch (e) {
      set({ info: { configured: false, baseUrl: null, streams: [], error: (e as Error).message } })
    }
  },
}))

/**
 * Old iOS (the legacy build) installed on the home screen never autoplays video: the
 * player stops at a play button. MJPEG is a series of images, so it needs no autoplay.
 */
const needsMjpeg = () =>
  import.meta.env.LEGACY && (navigator as { standalone?: boolean }).standalone === true

/**
 * The go2rtc source and player modes for a stream. MJPEG from an H.264 camera needs ffmpeg,
 * which go2rtc only uses for a stream set up as `<name>_mjpeg: ffmpeg:<name>#video=mjpeg`;
 * without that companion stream we keep the normal modes (a play button beats an error).
 */
export function playSource(stream: string, streams: string[], mjpeg: boolean) {
  const companion = `${stream}_mjpeg`
  return mjpeg && streams.includes(companion)
    ? { src: companion, mode: 'mjpeg' }
    : { src: stream, mode: 'webrtc,mse,hls,mjpeg' }
}

/** go2rtc's own player page. It picks WebRTC first and falls back to MSE/HLS/MJPEG. */
export const streamUrl = (baseUrl: string, stream: string, streams: string[]) => {
  const { src, mode } = playSource(stream, streams, needsMjpeg())
  return `${baseUrl}/stream.html?src=${encodeURIComponent(src)}&mode=${mode}`
}

export const frameUrl = (baseUrl: string, stream: string) =>
  `${baseUrl}/api/frame.jpeg?src=${encodeURIComponent(stream)}`
