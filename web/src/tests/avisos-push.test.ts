import { describe, expect, it } from 'vitest'
import { chaveParaBytes, estadoDoAmbiente } from '@/lib/avisos-push'

describe('estadoDoAmbiente', () => {
  it('no iPhone sem o painel instalado, pede para instalar', () => {
    expect(estadoDoAmbiente({ temPush: false, ios: true, instalado: false })).toBe('instalar-ios')
    expect(estadoDoAmbiente({ temPush: true, ios: true, instalado: false })).toBe('instalar-ios')
  })

  it('no iPhone com o painel instalado, segue para a verificação', () => {
    expect(estadoDoAmbiente({ temPush: true, ios: true, instalado: true })).toBeNull()
  })

  it('iPhone instalado mas com iOS antigo (sem push) não tem suporte', () => {
    expect(estadoDoAmbiente({ temPush: false, ios: true, instalado: true })).toBe('sem-suporte')
  })

  it('Android e computador com push seguem para a verificação, mesmo sem instalar', () => {
    expect(estadoDoAmbiente({ temPush: true, ios: false, instalado: false })).toBeNull()
    expect(estadoDoAmbiente({ temPush: false, ios: false, instalado: false })).toBe('sem-suporte')
  })
})

describe('chaveParaBytes', () => {
  it('converte base64 url-safe sem padding (formato das chaves VAPID)', () => {
    // "-_8" em base64 url-safe = bytes 0xfb 0xff
    expect(Array.from(chaveParaBytes('-_8'))).toEqual([0xfb, 0xff])
    expect(Array.from(chaveParaBytes('AQID'))).toEqual([1, 2, 3])
  })

  it('uma chave pública VAPID tem 65 bytes', () => {
    const chave = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
    expect(chaveParaBytes(chave)).toHaveLength(65)
  })
})
