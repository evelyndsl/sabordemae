import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { FormStatus } from '@/components/form-status'
import { Button } from '@/components/ui/button'
import { api, ApiError } from '@/lib/api'
import {
  ambienteAtual,
  ativarAvisos,
  desativarAvisos,
  estadoDoAmbiente,
  inscricaoAtual,
  mensagemDeErro,
  painelUsaAvisos,
  sincronizarInscricao,
  type EstadoAvisos,
} from '@/lib/avisos-push'

const TEXTOS: Partial<Record<EstadoAvisos, string>> = {
  'instalar-ios':
    'No iPhone, os avisos só funcionam com o painel instalado: abra esta página no Safari, toque em Compartilhar → "Adicionar à Tela de Início", entre pelo ícone "Painel" e ative aqui.',
  'sem-suporte': 'Este navegador não recebe avisos. Use o Chrome no Android ou no computador, ou o painel instalado no iPhone.',
  'sem-app': 'Os avisos só funcionam no site publicado (não no modo de desenvolvimento).',
  'nao-configurado': 'Os avisos ainda não foram configurados no servidor (chaves VAPID da API).',
  bloqueado:
    'Os avisos foram bloqueados neste aparelho. Libere as notificações do site (ou do app "Painel") nas configurações do aparelho e recarregue a página.',
  desativado: 'Receba um aviso a cada novo pedido, mesmo com o painel fechado. Ative em cada aparelho que deve tocar.',
  ativado: 'Este aparelho recebe um aviso a cada novo pedido, mesmo com o painel fechado. Sair do painel desativa os avisos aqui.',
}

/** Liga e desliga o aviso de novo pedido (Web Push) neste aparelho. Fica em Configurações. */
export function AvisosAparelho() {
  const [estado, setEstado] = useState<EstadoAvisos>('carregando')
  const [chave, setChave] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string>()

  useEffect(() => {
    let ativo = true
    const definir = (e: EstadoAvisos) => ativo && setEstado(e)

    ;(async () => {
      const doAmbiente = estadoDoAmbiente(ambienteAtual())
      if (doAmbiente) return definir(doAmbiente)
      if (!(await navigator.serviceWorker.getRegistration())) return definir('sem-app')

      const { chavePublica } = await api.chavePush()
      if (!ativo) return
      setChave(chavePublica)
      if (!chavePublica) return definir('nao-configurado')
      if (Notification.permission === 'denied') return definir('bloqueado')

      const inscricao = painelUsaAvisos() ? await inscricaoAtual() : null
      if (inscricao) void sincronizarInscricao(inscricao)
      definir(inscricao && Notification.permission === 'granted' ? 'ativado' : 'desativado')
    })().catch(() => {
      if (!ativo) return
      setErro('Não foi possível verificar os avisos. Tente recarregar a página.')
      setEstado('desativado')
    })

    return () => {
      ativo = false
    }
  }, [])

  async function alternar() {
    setErro(undefined)
    setOcupado(true)
    try {
      if (estado === 'ativado') {
        await desativarAvisos()
        setEstado('desativado')
      } else if (chave) {
        setEstado(await ativarAvisos(chave))
      }
    } catch (err) {
      console.error('Avisos de novo pedido:', err)
      setErro(err instanceof ApiError ? err.message : mensagemDeErro(err))
    } finally {
      setOcupado(false)
    }
  }

  const podeAlternar = estado === 'ativado' || (estado === 'desativado' && chave !== null)

  return (
    <section className="section">
      <h3 className="section__title">
        <BellRing className="mr-2 inline size-4 align-[-0.125em]" aria-hidden="true" />
        Avisos de novo pedido neste aparelho
      </h3>
      <p className="section__hint">{estado === 'carregando' ? 'Verificando este aparelho...' : TEXTOS[estado]}</p>
      {podeAlternar && (
        <div className="form-actions">
          <Button type="button" variant={estado === 'ativado' ? 'outline' : 'default'} disabled={ocupado} onClick={alternar}>
            {ocupado ? 'Aguarde...' : estado === 'ativado' ? 'Desativar avisos' : 'Ativar avisos'}
          </Button>
          <FormStatus error={erro} />
        </div>
      )}
      {!podeAlternar && erro && <FormStatus error={erro} />}
    </section>
  )
}
