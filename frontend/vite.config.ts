import legacy from '@vitejs/plugin-legacy'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { oldSafariCss } from './build/oldSafariCss.ts'

// In dev, Vite serves the UI and proxies API + SignalR to the ASP.NET Core backend.
export default defineConfig({
  plugins: [
    react(),
    // Two builds: new browsers load the normal one, older ones (iOS 12 on an old iPad) fail the
    // plugin's "modern browser" check and get a translated build with polyfills instead.
    legacy({ targets: ['defaults', 'safari >= 12', 'ios_saf >= 12'] }),
  ],
  // The CSS is shared by both builds: fallbacks for old Safari that newer browsers override.
  css: { postcss: { plugins: [oldSafariCss()] } },
  server: {
    host: true,
    // Open the dev server from a tablet by name (e.g. http://pcdaan.local:5173). A leading dot = that name and all names under it.
    allowedHosts: ['.local'],
    proxy: {
      '/api': 'http://localhost:5080',
      '/hubs': { target: 'http://localhost:5080', ws: true },
    },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 800, cssTarget: ['safari12'] },
})
