/// <reference lib="webworker" />
// Service worker do app (compilado pelo vite-plugin-pwa, estratégia injectManifest).
// 1. Guarda o "esqueleto" do app para abrir rápido (a API nunca passa por aqui: está em outro domínio).
// 2. Recebe os avisos (Web Push) e os mostra como notificação: novo pedido para o lojista, andamento para o cliente.
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

// Versão nova publicada = assume na hora (equivale ao registerType 'autoUpdate').
self.skipWaiting()
clientsClaim()

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
// Qualquer rota do app (/pedido, /admin/...) abre pelo index.html salvo.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))

interface AvisoPush {
  title: string
  body: string
  url: string
  tag: string
}

const AVISO_PADRAO: AvisoPush = { title: 'Sabor de Mãe', body: 'Abra o app para ver.', url: '/pedido', tag: 'pedido' }

function lerAviso(event: PushEvent): AvisoPush {
  try {
    return { ...AVISO_PADRAO, ...(event.data?.json() as Partial<AvisoPush>) }
  } catch {
    return AVISO_PADRAO
  }
}

self.addEventListener('push', (event) => {
  const aviso = lerAviso(event)
  // O iPhone exige que todo push mostre uma notificação; sem isso, ele corta a permissão.
  event.waitUntil(
    self.registration.showNotification(aviso.title, {
      body: aviso.body,
      tag: aviso.tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      data: { url: aviso.url },
    }),
  )
})

// Toque na notificação: abre o pedido, reaproveitando uma janela já aberta do mesmo app (painel ou cliente).
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL((event.notification.data as { url?: string } | null)?.url ?? '/pedido', self.location.origin)
  const ehDoPainel = (url: URL) => url.pathname.startsWith('/admin')

  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const janela = janelas.find((j) => ehDoPainel(new URL(j.url)) === ehDoPainel(destino))
      if (janela) {
        await janela.focus()
        if ('navigate' in janela) await janela.navigate(destino.href)
        return
      }
      await self.clients.openWindow(destino.href)
    })(),
  )
})
