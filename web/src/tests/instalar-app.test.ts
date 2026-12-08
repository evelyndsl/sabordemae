import { describe, expect, it } from 'vitest'
import { DIAS_DISPENSADO, detectarPlataforma, ehSafariIos, estaInstalado, foiDispensadoRecentemente } from '@/lib/instalar-app'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

describe('detectarPlataforma', () => {
  it('reconhece o iPhone', () => {
    expect(detectarPlataforma({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5 })).toBe('ios')
  })

  it('reconhece o iPad que se apresenta como Mac (tem toque)', () => {
    expect(detectarPlataforma({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 })).toBe('ios')
  })

  it('não confunde um Mac de verdade com iPad', () => {
    expect(detectarPlataforma({ userAgent: IPAD_DESKTOP, maxTouchPoints: 0 })).toBe('outra')
  })

  it('Android não é iOS', () => {
    expect(detectarPlataforma({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe('outra')
  })
})

describe('ehSafariIos', () => {
  it('aceita o Safari e recusa o Chrome do iPhone', () => {
    expect(ehSafariIos(IPHONE_SAFARI)).toBe(true)
    expect(ehSafariIos(IPHONE_CHROME)).toBe(false)
  })
})

describe('estaInstalado', () => {
  const janela = (standaloneMedia: boolean, standaloneIos?: boolean) =>
    ({
      matchMedia: () => ({ matches: standaloneMedia }) as MediaQueryList,
      navigator: { standalone: standaloneIos } as Navigator & { standalone?: boolean },
    }) as Parameters<typeof estaInstalado>[0]

  it('detecta o app aberto da tela inicial (Android e iPhone)', () => {
    expect(estaInstalado(janela(true))).toBe(true)
    expect(estaInstalado(janela(false, true))).toBe(true)
  })

  it('no navegador comum não está instalado', () => {
    expect(estaInstalado(janela(false))).toBe(false)
  })
})

describe('foiDispensadoRecentemente', () => {
  const agora = Date.UTC(2026, 11, 8)
  const dia = 24 * 60 * 60 * 1000

  it('sem registro, o convite pode aparecer', () => {
    expect(foiDispensadoRecentemente(null, agora)).toBe(false)
    expect(foiDispensadoRecentemente('lixo', agora)).toBe(false)
  })

  it(`some por ${DIAS_DISPENSADO} dias e depois volta`, () => {
    expect(foiDispensadoRecentemente(String(agora - dia), agora)).toBe(true)
    expect(foiDispensadoRecentemente(String(agora - DIAS_DISPENSADO * dia), agora)).toBe(false)
  })
})
