import { create } from 'zustand'

export interface CameraPopup { stream: string; title?: string; until: number; sound: boolean }

/** Camera pop-up (doorbell/motion). Also wakes the screensaver. */
export const usePopup = create<{ popup: CameraPopup | null; show: (p: Omit<CameraPopup, 'until'> & { seconds: number }) => void; close: () => void }>((set) => ({
  popup: null,
  show: ({ seconds, ...p }) => set({ popup: { ...p, until: Date.now() + seconds * 1000 } }),
  close: () => set({ popup: null }),
}))
