/**
 * O site tem dois apps instaláveis:
 * - o do cliente (manifest.webmanifest, gerado pelo vite-plugin-pwa), que abre em /pedido;
 * - o do painel (public/manifest-admin.webmanifest), que abre em /admin.
 * No build, /admin/* é servido pelo admin.html (vercel.json), que já traz o manifesto do painel no HTML;
 * a troca por JavaScript abaixo só garante o mesmo comportamento no `npm run dev` e na navegação interna.
 * O manifesto do painel só é oferecido em páginas /admin, então o app do cliente
 * não tem nenhum botão ou atalho para o painel. Para instalar o painel, abra /admin/login
 * e toque em "Instalar" no convite, ou use "Instalar app" (Android) ou Compartilhar → "Adicionar à Tela de Início" (iPhone).
 */
export const MANIFESTO_CLIENTE = { href: '/manifest.webmanifest', titulo: 'Sabor de Mãe' }
export const MANIFESTO_PAINEL = { href: '/manifest-admin.webmanifest', titulo: 'Painel' }

export function manifestoDaRota(pathname: string) {
  return pathname === '/admin' || pathname.startsWith('/admin/') ? MANIFESTO_PAINEL : MANIFESTO_CLIENTE
}

/** Troca o manifesto e o nome do ícone do iPhone conforme a página. */
export function aplicarManifesto(pathname: string) {
  const { href, titulo } = manifestoDaRota(pathname)

  let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'manifest'
    document.head.appendChild(link)
  }
  if (link.getAttribute('href') !== href) link.setAttribute('href', href)

  const tituloIos = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
  if (tituloIos) tituloIos.content = titulo
}
