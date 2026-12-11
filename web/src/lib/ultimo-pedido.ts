import { armazenamentoPadrao, lerConsentimento, type Armazenamento } from '@/lib/consentimento'

// Código do último pedido feito neste aparelho, para o cliente reabrir o acompanhamento sem digitar.
// Guardamos só o código (o resto vem da API) e, como o restante, só com o consentimento "aceito".
export const ULTIMO_PEDIDO_KEY = 'saborDeMae:ultimoPedido'

const CODIGO = /^[A-Z0-9]{8}$/

export function carregarUltimoPedido(storage: Armazenamento | null = armazenamentoPadrao()): string | null {
  if (lerConsentimento(storage) !== 'aceito') return null
  try {
    const codigo = storage?.getItem(ULTIMO_PEDIDO_KEY)
    return codigo && CODIGO.test(codigo) ? codigo : null // valor editado à mão é ignorado
  } catch {
    return null
  }
}

export function salvarUltimoPedido(codigo: string, storage: Armazenamento | null = armazenamentoPadrao()) {
  if (lerConsentimento(storage) !== 'aceito') return
  try {
    storage?.setItem(ULTIMO_PEDIDO_KEY, codigo)
  } catch { /* armazenamento cheio ou bloqueado: o pedido não depende disso */ }
}

export function apagarUltimoPedido(storage: Armazenamento | null = armazenamentoPadrao()) {
  try {
    storage?.removeItem(ULTIMO_PEDIDO_KEY)
  } catch { /* ignorar */ }
}
