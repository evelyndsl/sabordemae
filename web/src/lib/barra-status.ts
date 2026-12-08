/**
 * Pinta a barra de status do celular (e a barra do navegador no Android) com o fundo da tela atual.
 * Chame sempre que o tema, a marca ou a área (cliente/painel) mudar.
 */
export function sincronizarCorDaBarra() {
  const fundo = getComputedStyle(document.documentElement).getPropertyValue('--background').trim()
  if (!fundo) return

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  meta.content = fundo
}
