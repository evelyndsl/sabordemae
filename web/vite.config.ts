import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Service worker próprio (src/sw.ts): além do cache, recebe o aviso de novo pedido (Web Push).
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Versão nova publicada = o app se atualiza sozinho na próxima abertura (o sw.ts chama skipWaiting).
      registerType: 'autoUpdate',
      // Ícones gerados por `npm run pwa:icons` (pwa-assets.config.ts).
      pwaAssets: { config: true, overrideManifestIcons: true, injectThemeColor: false },
      manifest: {
        id: '/',
        name: 'Sabor de Mãe',
        short_name: 'Sabor de Mãe',
        description: 'Peça mini salgados do Sabor de Mãe: escolha os sabores, entrega ou retirada e acompanhe o pedido.',
        lang: 'pt-BR',
        start_url: '/pedido',
        // Só /pedido: com '/', o app do cliente englobaria /admin e o celular não instalaria o painel à parte.
        scope: '/pedido',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fff8f0',
        theme_color: '#fff8f0',
        categories: ['food', 'shopping'],
      },
      injectManifest: {
        // Só o "esqueleto" do app (HTML, JS, CSS, fontes e ícones) fica salvo no aparelho.
        // A API está em outro domínio e não passa pelo cache: pedidos, preços e status são sempre ao vivo.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
