import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Gera os ícones do app (Android, iPhone e favicon) a partir de public/favicon.svg.
// Rode `npm run pwa:icons` sempre que o favicon mudar.
const FUNDO = '#f6f6f6' // fundo claro da marca (o mesmo de styles/index.css)

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: FUNDO } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: FUNDO } },
  },
  images: ['public/favicon.svg'],
})
