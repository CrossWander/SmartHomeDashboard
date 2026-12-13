import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config'

// public/icon.svg is a full square tile with the house well inside the safe zone: the system rounds or masks it, so
// no padding and no white margin. The browser tab uses public/favicon.svg (the house alone, no tile).
export default defineConfig({
  preset: {
    ...preset,
    transparent: { ...preset.transparent, padding: 0 },
    maskable: { ...preset.maskable, padding: 0 },
    apple: { ...preset.apple, padding: 0 },
  },
  images: ['public/icon.svg'],
})
