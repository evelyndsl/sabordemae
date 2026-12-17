import { useCallback, useEffect, useRef, useState } from 'react'

interface FetchState<T> {
  data?: T
  error?: Error
  loading: boolean
}

/** Atualização periódica. Um número sozinho equivale a `{ intervalMs }`. */
export interface Polling {
  intervalMs: number
  /** true = continua consultando com a aba oculta (padrão: pausa até a aba voltar a aparecer). */
  emSegundoPlano?: boolean
  /** Chamada a cada intervalo: false pula a consulta (ex.: fora do horário, pedido já finalizado). */
  ativo?: (agora: Date) => boolean
}

const abaOculta = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

/**
 * Busca dados ao montar e quando `deps` mudam. Com `polling`, atualiza em segundo plano
 * (sem piscar o loading). `mutate` altera os dados já carregados (ex.: após uma ação).
 *
 * Cada consulta acorda o banco (Neon), que só suspende depois de 5 min sem uso. Por isso o polling
 * pausa quando a aba fica oculta e consulta de novo assim que ela volta, se o intervalo já passou.
 */
export function useFetch<T>(fetcher: () => Promise<T>, deps: unknown[] = [], polling?: number | Polling) {
  const [state, setState] = useState<FetchState<T>>({ loading: true })
  const [tick, setTick] = useState(0)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const config: Polling | undefined = typeof polling === 'number' ? { intervalMs: polling } : polling
  const configRef = useRef(config)
  configRef.current = config
  const ultimaConsulta = useRef(0)
  const intervalMs = config?.intervalMs

  useEffect(() => {
    let alive = true
    ultimaConsulta.current = Date.now()
    setState((s) => (s.data === undefined ? { loading: true } : { ...s, loading: false }))
    fetcherRef
      .current()
      .then((data) => alive && setState({ data, loading: false }))
      .catch((error: Error) => alive && setState((s) => ({ data: s.data, error, loading: false })))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  useEffect(() => {
    if (!intervalMs) return
    const deveConsultar = () => {
      const c = configRef.current
      if (!c) return false
      if (abaOculta() && !c.emSegundoPlano) return false
      return c.ativo ? c.ativo(new Date()) : true
    }
    const id = setInterval(() => {
      if (deveConsultar()) setTick((t) => t + 1)
    }, intervalMs)
    const aoMudarVisibilidade = () => {
      if (!abaOculta() && Date.now() - ultimaConsulta.current >= intervalMs && deveConsultar()) setTick((t) => t + 1)
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    }
  }, [intervalMs])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const mutate = useCallback(
    (update: (data: T) => T) => setState((s) => (s.data === undefined ? s : { ...s, data: update(s.data) })),
    [],
  )

  return { ...state, reload, mutate }
}
