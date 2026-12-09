/// <reference lib="webworker" />
// Service worker do app (compilado pelo vite-plugin-pwa, estratégia injectManifest).
// 1. Guarda o "esqueleto" do app para abrir rápido (a API nunca passa por aqui: está em outro domínio).
// 2. Recebe o aviso de novo pedido (Web Push) e o mostra como notificação no aparelho do lojista.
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

const AVISO_PADRAO: AvisoPush = { title: 'Novo pedido', body: 'Abra o painel para ver.', url: '/admin/dashboard', tag: 'pedido' }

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

// Toque na notificação: abre o pedido no painel, reaproveitando uma janela do painel já aberta.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL((event.notification.data as { url?: string } | null)?.url ?? '/admin/dashboard', self.location.origin)

  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const doPainel = janelas.find((j) => new URL(j.url).pathname.startsWith('/admin')) ?? janelas[0]
      if (doPainel) {
        await doPainel.focus()
        if ('navigate' in doPainel) await doPainel.navigate(destino.href)
        return
      }
      await self.clients.openWindow(destino.href)
    })(),
  )
})
