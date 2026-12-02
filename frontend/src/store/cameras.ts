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

/** go2rtc's own player page. It picks WebRTC first and falls back to MSE/HLS/MJPEG. */
export const streamUrl = (baseUrl: string, stream: string) =>
  `${baseUrl}/stream.html?src=${encodeURIComponent(stream)}&mode=webrtc,mse,hls,mjpeg`

export const frameUrl = (baseUrl: string, stream: string) =>
  `${baseUrl}/api/frame.jpeg?src=${encodeURIComponent(stream)}`
