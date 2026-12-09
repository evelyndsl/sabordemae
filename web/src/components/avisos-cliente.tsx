import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { FormStatus } from '@/components/form-status'
import { Button } from '@/components/ui/button'
import { api, ApiError } from '@/lib/api'
import { ativarAvisosCliente, desativarAvisosCliente, vincularPedido } from '@/lib/avisos-cliente'
import {
  ambienteAtual,
  clienteUsaAvisos,
  estadoDoAmbiente,
  inscricaoAtual,
  mensagemDeErro,
  type EstadoAvisos,
} from '@/lib/avisos-push'

const TEXTOS: Partial<Record<EstadoAvisos, string>> = {
  desativado: 'Saiba quando seu pedido for preparado e quando sair, mesmo com o app fechado. É só ativar uma vez.',
  ativado: 'Você será avisado sobre o andamento deste e dos próximos pedidos.',
  bloqueado: 'As notificações deste app estão bloqueadas. Libere nas configurações do aparelho e abra o app de novo.',
}

interface Props {
  /** Pedido aberto: é ligado aos avisos. */
  codigo?: string
  /** Na tela de pedido novo, some depois de ativado. */
  soConvite?: boolean
}

/** Convite e controle dos avisos do cliente. Só aparece no app instalado. */
export function AvisosCliente({ codigo, soConvite = false }: Props) {
  const [estado, setEstado] = useState<EstadoAvisos>('carregando')
  const [chave, setChave] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string>()

  useEffect(() => {
    if (codigo) void vincularPedido(codigo)
  }, [codigo])

  useEffect(() => {
    let ativo = true
    ;(async () => {
      const ambiente = ambienteAtual()
      if (!ambiente.instalado || estadoDoAmbiente(ambiente)) return
      if (!(await navigator.serviceWorker.getRegistration())) return

      const { chavePublica } = await api.chavePushCliente()
      if (!ativo || !chavePublica) return
      setChave(chavePublica)
      if (Notification.permission === 'denied') return setEstado('bloqueado')

      const ativado = clienteUsaAvisos() && Notification.permission === 'granted' && (await inscricaoAtual()) !== null
      if (ativo) setEstado(ativado ? 'ativado' : 'desativado')
    })().catch(() => {}) // sem conseguir verificar, o convite não aparece
    return () => {
      ativo = false
    }
  }, [])

  async function alternar() {
    setErro(undefined)
    setOcupado(true)
    try {
      if (estado === 'ativado') {
        await desativarAvisosCliente()
        setEstado('desativado')
      } else if (chave) {
        setEstado(await ativarAvisosCliente(chave, codigo))
      }
    } catch (err) {
      console.error('Avisos do pedido:', err)
      setErro(err instanceof ApiError ? err.message : mensagemDeErro(err))
    } finally {
      setOcupado(false)
    }
  }

  if (estado === 'carregando' || (soConvite && estado !== 'desativado')) return null

  return (
    <section className="section">
      <h2 className="section__title">
        <BellRing className="mr-2 inline size-4 align-[-0.125em]" aria-hidden="true" />
        Avisos dos seus pedidos
      </h2>
      <p className="section__hint">{TEXTOS[estado]}</p>
      {estado !== 'bloqueado' && (
        <div className="form-actions">
          <Button type="button" variant={estado === 'ativado' ? 'outline' : 'default'} disabled={ocupado} onClick={alternar}>
            {ocupado ? 'Aguarde...' : estado === 'ativado' ? 'Desativar avisos' : 'Ativar avisos'}
          </Button>
          <FormStatus error={erro} />
        </div>
      )}
    </section>
  )
}
