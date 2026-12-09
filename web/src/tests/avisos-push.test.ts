import { describe, expect, it } from 'vitest'
import {
  CLIENTE_KEY,
  PAINEL_KEY,
  chaveParaBytes,
  clienteUsaAvisos,
  estadoDoAmbiente,
  fixarUsoDoPainel,
  marcarUso,
  mensagemDeErro,
  painelUsaAvisos,
} from '@/lib/avisos-push'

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

describe('mensagemDeErro', () => {
  const erro = (name: string, message = 'detalhe') => Object.assign(new Error(message), { name })

  it('explica a falha do serviço de push (Brave, janela anônima) sem o detalhe técnico', () => {
    const msg = mensagemDeErro(erro('AbortError', 'Registration failed - push service error'))
    expect(msg).toContain('brave://settings/privacy')
    expect(msg).not.toContain('Registration failed')
  })

  it('aponta a chave VAPID inválida', () => {
    expect(mensagemDeErro(erro('InvalidAccessError'))).toContain('VAPID_PUBLIC_KEY')
  })

  it('erro desconhecido mostra a mensagem genérica', () => {
    expect(mensagemDeErro(erro('TypeError', 'algo quebrou'))).toBe('Não foi possível ativar os avisos neste aparelho. Tente de novo.')
  })
})

describe('uso da inscrição pelo painel e pelo cliente', () => {
  const memoria = () => {
    const dados = new Map<string, string>()
    return {
      getItem: (k: string) => dados.get(k) ?? null,
      setItem: (k: string, v: string) => void dados.set(k, v),
      removeItem: (k: string) => void dados.delete(k),
    }
  }

  it('inscrição sem marca é do painel', () => {
    const storage = memoria()
    expect(painelUsaAvisos(storage)).toBe(true)
    expect(clienteUsaAvisos(storage)).toBe(false)
  })

  it('cliente que ativa num aparelho sem inscrição não vira painel', () => {
    const storage = memoria()
    fixarUsoDoPainel(false, storage)
    marcarUso(CLIENTE_KEY, true, storage)
    expect(painelUsaAvisos(storage)).toBe(false)
    expect(clienteUsaAvisos(storage)).toBe(true)
  })

  it('cliente que ativa num aparelho do painel mantém os dois', () => {
    const storage = memoria()
    fixarUsoDoPainel(true, storage)
    marcarUso(CLIENTE_KEY, true, storage)
    expect(painelUsaAvisos(storage)).toBe(true)
    expect(clienteUsaAvisos(storage)).toBe(true)
  })

  it('não sobrescreve a escolha que o painel já fez', () => {
    const storage = memoria()
    marcarUso(PAINEL_KEY, false, storage)
    fixarUsoDoPainel(true, storage)
    expect(painelUsaAvisos(storage)).toBe(false)
  })
})
