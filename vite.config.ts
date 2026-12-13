import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/SmartHomeDashboard/'

export default defineConfig({
  base,
  plugins: [
    // The station store and its Bluetooth listeners live once per page: a hot module swap starts a
    // second set while the old one keeps recording, so any code edit reloads the whole page instead.
    {
      name: 'full-reload',
      hotUpdate({ modules }) {
        if (!modules.length) return
        this.environment.hot.send({ type: 'full-reload' })
        return []
      },
    },
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer', // the service worker's registration does not hold up the first paint
      // Fonts only for Latin and Cyrillic: the app must look the same offline. Not Firebase (170 KB gzipped): only a
      // device that signed in fetches it, and the cloud needs the network anyway.
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}', '**/*-{latin,cyrillic}-wght-normal-*.woff2'],
        globIgnores: ['**/firebase-*.js'],
      },
      // The globs above already take every icon: listing them again only doubled entries in the precache list.
      includeManifestIcons: false,
      manifest: {
        name: 'Розумний дім',
        short_name: 'Розумний дім',
        description: 'Заряд станції FOSSiBOT і до котрої години його вистачить',
        lang: 'uk',
        theme_color: '#0E1013',
        background_color: '#0E1013',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
})
