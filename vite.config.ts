import { createHash } from 'node:crypto'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/SmartHomeDashboard/'

// What the built site may load. Firebase: the Google sign-in (gapi script, the auth domain's frame, the token servers)
// and Firestore; the schedule from raw.githubusercontent.com; Telegram's API. Styles inline too: Vue writes static
// markup with style attributes in one go, and a style cannot run code.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com", // + the hashes of index.html's inline scripts
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self' https://raw.githubusercontent.com https://api.telegram.org https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
  'frame-src https://*.firebaseapp.com',
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
]

export default defineConfig({
  base,
  plugins: [
    // GitHub Pages sets no headers: the policy goes in a meta tag, first in <head> so it covers the theme script. Only in
    // the build: the dev server's client needs its websocket. The inline scripts' hashes are taken here, so an edit keeps
    // them allowed.
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
        const policy = CSP.map((d) => (d.startsWith('script-src') ? [d, ...hashes].join(' ') : d)).join('; ')
        return html.replace('<meta charset="utf-8">', `$&\n<meta http-equiv="Content-Security-Policy" content="${policy}">`)
      },
    },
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
      // Our own worker (src/sw.ts): it refuses a file GitHub Pages hands out empty.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Fonts only for Latin and Cyrillic, and only those every page has: the app must look the same offline (a palette's
      // own font sw.ts keeps once it is used). Not Firebase (170 KB gzipped): only a
      // device that signed in fetches it, and the cloud needs the network anyway.
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}', '**/{inter,manrope}-{latin,cyrillic}-wght-normal-*.woff2'],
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
  // Styles are empty in tests; station.css and wall.css are read by their own. The clock is Kyiv's, as the site's users'
  // is: on GitHub it is UTC, and the evening of a test was night there.
  test: { environment: 'node', env: { TZ: 'Europe/Kyiv' }, setupFiles: 'src/i18n/testBrowser.ts', css: { include: [/(station|wall)\.css/] } },
})
