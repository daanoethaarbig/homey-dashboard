import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In dev, Vite serves the UI and proxies API + SignalR to the ASP.NET Core backend.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    // Open the dev server from a tablet by name (e.g. http://pcdaan.local:5173). A leading dot = that name and all names under it.
    allowedHosts: ['.local'],
    proxy: {
      '/api': 'http://localhost:5080',
      '/hubs': { target: 'http://localhost:5080', ws: true },
    },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 800 },
})
