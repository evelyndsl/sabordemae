import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { VitePWA } from 'vite-plugin-pwa'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/**
 * No admin.html, aponta o manifesto para o do painel. O vite-plugin-pwa injeta o do cliente nos HTMLs já
 * gerados (no closeBundle), então a troca vem depois dele e falha o build se não achar o link.
 */
function manifestoDoPainel(): Plugin {
  let outDir = 'dist'
  return {
    name: 'manifesto-do-painel',
    configResolved: (config) => void (outDir = config.build.outDir),
    closeBundle: {
      order: 'post',
      handler() {
        const arquivo = path.resolve(import.meta.dirname, outDir, 'admin.html')
        const html = readFileSync(arquivo, 'utf-8')
        if (!html.includes('href="/manifest.webmanifest"')) throw new Error('admin.html sem o link do manifesto do cliente')
        writeFileSync(arquivo, html.replace('href="/manifest.webmanifest"', 'href="/manifest-admin.webmanifest"'))
      },
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Versão nova publicada = o app se atualiza sozinho na próxima abertura.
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
        background_color: '#f6f6f6',
        theme_color: '#f6f6f6',
        categories: ['food', 'shopping'],
      },
      workbox: {
        // Só o "esqueleto" do app (HTML, JS, CSS, fontes e ícones) fica salvo no aparelho.
        // A API está em outro domínio e não passa pelo cache: pedidos, preços e status são sempre ao vivo.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // admin.html não entra no pré-cache: é servido pela rede (runtimeCaching abaixo).
        globIgnores: ['admin.html'],
        navigateFallback: '/index.html',
        // /admin tem HTML próprio (admin.html); o fallback do cliente não pode responder por ele.
        navigateFallbackDenylist: [/^\/admin(\/|$)/],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.mode === 'navigate' && /^\/admin(\/|$)/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'painel-html' },
          },
        ],
        cleanupOutdatedCaches: true,
      },
    }),
    manifestoDoPainel(), // depois do VitePWA, para trocar o link que ele injeta
  ],
  build: {
    rollupOptions: { input: { main: path.resolve(import.meta.dirname, 'index.html'), admin: path.resolve(import.meta.dirname, 'admin.html') } },
  },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
