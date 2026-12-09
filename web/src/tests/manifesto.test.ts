import { describe, expect, it } from 'vitest'
import { MANIFESTO_CLIENTE, MANIFESTO_PAINEL, manifestoDaRota } from '@/lib/manifesto'

describe('manifestoDaRota', () => {
  it('páginas do painel oferecem o app do painel', () => {
    expect(manifestoDaRota('/admin')).toBe(MANIFESTO_PAINEL)
    expect(manifestoDaRota('/admin/login')).toBe(MANIFESTO_PAINEL)
    expect(manifestoDaRota('/admin/pedidos/ABC123')).toBe(MANIFESTO_PAINEL)
  })

  it('páginas do cliente oferecem o app do cliente', () => {
    expect(manifestoDaRota('/')).toBe(MANIFESTO_CLIENTE)
    expect(manifestoDaRota('/pedido')).toBe(MANIFESTO_CLIENTE)
    expect(manifestoDaRota('/pedido/ABC123')).toBe(MANIFESTO_CLIENTE)
  })

  it('não confunde rotas que só começam com "admin"', () => {
    expect(manifestoDaRota('/administracao')).toBe(MANIFESTO_CLIENTE)
  })
})
