// Tipos espelhando o contrato da API (api/src/schemas). Valores em reais chegam como string ("44.00").

export type TipoEntrega = 'ENTREGA' | 'RETIRADA'
export type TipoPreparo = 'FRITO' | 'CONGELADO'
export type FormaPagamento = 'DINHEIRO' | 'CARTAO' | 'PIX'
export type StatusPedido =
  | 'PEDIDO_RECEBIDO' // status inicial de todo pedido
  | 'AGUARDANDO_PAGAMENTO' // só Pix
  | 'PAGAMENTO_APROVADO' // só Pix
  | 'AGUARDANDO'
  | 'EM_PRODUCAO'
  | 'EM_ROTA_ENTREGA'
  | 'PRONTO_RETIRADA'
  | 'FINALIZADO'
export type TipoChavePix = 'CPF' | 'CNPJ' | 'TELEFONE' | 'ALEATORIA'

export interface Sabor {
  id: number
  nome: string
}

export interface Valores {
  faixas: { quantidade: number; valor: string }[]
  acimaDe: { quantidade: number; valorPorUnidade: string }
  quantidadeMinima: number
  quantidadeMaxima: number
  passo: number
  /** Preços do salgado congelado; null = a loja não oferece. */
  congelado?: { faixas: { quantidade: number; valor: string }[]; valorPorUnidade: string } | null
  /** Preços salvos do congelado, mesmo com a venda desligada (painel). */
  congeladoCadastrado?: { faixas: { quantidade: number; valor: string }[]; valorPorUnidade: string } | null
  /** Reajuste que já vale e ainda é avisado (AAAA-MM-DD; `ate` = último dia do aviso). */
  reajusteRecente?: { desde: string; ate: string } | null
  /** Reajustes futuros, do mais próximo ao mais distante. */
  programados?: ReajusteProgramado[]
}

export interface ReajusteProgramado {
  /** AAAA-MM-DD: primeiro dia em que vale. */
  aPartirDe: string
  faixas: { quantidade: number; valor: string }[]
  valorPorUnidade: string
}

export interface TempoPreparo {
  minimoMin: number
  maximoMin: number
}

export interface TaxasEntrega {
  taxaAte49: string
  taxaDe50a199: string
  entregaGratisAPartirDe: number
}

export interface Pix {
  tipo: TipoChavePix
  chave: string
  chaveParaCopiar: string
  configurada: boolean
  titular: string | null
  banco: string | null
  /** WhatsApp do estabelecimento (só dígitos, DDD + número). */
  whatsapp: string | null
  /** Pedido para um dia seguinte: antecedência mínima do pagamento, em horas. */
  antecedencia: { ateLimiteHoras: number; acimaLimiteHoras: number; limiteUnidades: number }
}

export interface InstrucaoPix {
  /** true = pagar no ato do pedido. */
  imediato: boolean
  horasAntecedencia: number | null
  pagarAte: string | null
}

export interface Funcionamento {
  /** Horário de atendimento diário (HH:MM, Brasília). null nos dois = sem horário definido. */
  horarioAbertura: string | null
  horarioFechamento: string | null
  /** Dias com atendimento (0 = domingo ... 6 = sábado). Dia fora da lista = fechado o dia todo. */
  diasAtendimento: number[]
  /** Endereço mostrado a quem escolhe retirada. */
  enderecoRetirada: string | null
  /** Chave do admin: fecha o estabelecimento até ser desativada, independente do horário. */
  estabelecimentoFechado: boolean
  /** Resultado agora (fechado manualmente ou fora do horário = false). */
  aberto: boolean
  motivoFechado: 'FECHADO_MANUAL' | 'FERIAS' | 'FORA_DO_HORARIO' | null
  /** false = há uma pausa de entrega hoje, em andamento ou marcada para mais tarde. */
  entregaHoje: boolean
  /** Pausa de entrega de hoje; null quando não há ou já terminou. */
  pausaEntrega: PausaEntrega | null
  /** false = entrega "assim que ficar pronto" indisponível agora. */
  entregaImediata: boolean
  /** Férias em andamento ou futuras; null quando não há ou já acabaram. */
  ferias: Ferias | null
}

/** Horários HH:MM. `de` null = desde o começo do dia; `ate` null = até o fim do dia. */
export interface PausaEntrega {
  de: string | null
  ate: string | null
}

/** Primeiro e último dia fechado (AAAA-MM-DD, inclusive). */
export interface Ferias {
  inicio: string
  fim: string
}

/** Os dois null removem as férias. */
export type SalvarFeriasBody = Ferias | { inicio: null; fim: null }

export interface SalvarFuncionamentoBody {
  horarioAbertura: string | null
  horarioFechamento: string | null
  estabelecimentoFechado: boolean
  entregaHoje: boolean
  /** Só vale com entregaHoje false; null = o dia todo. */
  pausaEntrega: PausaEntrega | null
  diasAtendimento?: number[]
}

export interface Catalogo {
  sabores: Sabor[]
  /** Bebidas que o cliente pode escolher (vazio = a seção não aparece). */
  bebidas: Bebida[]
  valores: Valores
  tempo: TempoPreparo
  taxas: TaxasEntrega
  pix: Pix
  funcionamento: Funcionamento
}

export interface Pedido {
  codigo: string
  status: StatusPedido
  nomeCliente: string
  preparo: TipoPreparo
  tipoEntrega: TipoEntrega
  /** Entrega: rua ou avenida. Pedidos antigos podem ter número e bairro dentro dele. */
  endereco: string | null
  numero: string | null
  bairro: string | null
  pontoReferencia: string | null
  observacao: string | null
  /** Retirada: onde buscar (endereço do estabelecimento na hora do pedido). */
  enderecoRetirada: string | null
  /** Data e hora pedidas pelo cliente; null = "para quando ficar pronto". */
  horarioAgendado: string | null
  /** Só para pedidos sem horário agendado: informado pelo admin. */
  tempoPreparoMin: number | null
  previsaoEm: string | null
  formaPagamento: FormaPagamento
  /** Só dinheiro: precisa de troco e para quanto (valor em reais, string). */
  troco: { precisa: boolean; para: string | null } | null
  instrucaoPix: InstrucaoPix | null
  quantidadeTotal: number
  subtotal: string
  taxaEntrega: string
  total: string
  /** Cupom usado (null = nenhum) e o desconto já abatido do total ("0.00" sem cupom). */
  cupom: string | null
  desconto: string
  /** Bebidas pedidas (o valor já está no total); vazio = sem bebida. valor = valorUnitario x quantidade. */
  bebidas: { nome: string; quantidade: number; valorUnitario: string; valor: string }[]
  /** Soma das bebidas (já incluída no total). */
  totalBebidas: string
  criadoEm: string
  /** quantidade null = o cliente só escolheu o sabor (a loja divide as unidades). */
  itens: { sabor: string; quantidade: number | null }[]
}

// Visão do admin: inclui o telefone (só dígitos).
export interface PedidoAdmin extends Pedido {
  telefone: string
}

export type TipoDesconto = 'PERCENTUAL' | 'VALOR'

export interface Cupom {
  codigo: string
  tipoDesconto: TipoDesconto
  /** PERCENTUAL: "10.00" = 10%. VALOR: reais. */
  valor: string
  /** Teto do desconto percentual, em reais (null = sem teto). */
  descontoMaximo: string | null
}

export type TipoCupom = 'UNICO' | 'PERIODO' | 'EXCLUSIVO'

export interface CupomAdmin extends Cupom {
  id: number
  tipo: TipoCupom
  /** Só por período (AAAA-MM-DD, inclusive). */
  inicio: string | null
  fim: string | null
  ativo: boolean
  usos: number
}

/** Datas só em cupons por período; o início só muda se o cupom nunca foi usado. */
export interface AtualizarCupomBody {
  ativo?: boolean
  inicio?: string
  fim?: string
}

export interface CriarCupomBody {
  codigo: string
  tipo: TipoCupom
  tipoDesconto: TipoDesconto
  valor: number
  /** Só percentual; obrigatório em uso único e por período. */
  descontoMaximo?: number
  inicio?: string
  fim?: string
}

export interface CriarPedidoBody {
  /** Código do cupom de desconto. */
  cupom?: string
  nomeCliente: string
  telefone: string
  quantidade: number
  /** Com quantidade em todos os itens, ou sem em nenhum (só a escolha dos sabores). */
  sabores: { saborId: number; quantidade?: number }[]
  /** Bebidas com quantidade; [] = não quer bebida. Obrigatório quando há bebidas à venda. */
  bebidas?: { bebidaId: number; quantidade: number }[]
  /** Ausente = frito. */
  preparo?: TipoPreparo
  tipoEntrega: TipoEntrega
  /** Entrega: rua ou avenida, número e bairro são obrigatórios. */
  endereco?: string
  numero?: string
  bairro?: string
  /** Opcional, só na entrega. */
  pontoReferencia?: string
  /** Opcional, até 500 caracteres. */
  observacao?: string
  /** Omitido = "para quando ficar pronto". */
  horarioAgendado?: string
  formaPagamento: FormaPagamento
  /** Só dinheiro. */
  precisaTroco?: boolean
  /** Valor da nota (em reais), obrigatório quando precisaTroco. */
  trocoPara?: number
}

export interface SalvarPixBody {
  tipo: TipoChavePix
  chave: string
  titular: string
  banco: string
  whatsapp: string
  antecedenciaAteLimiteHoras: number
  antecedenciaAcimaLimiteHoras: number
}

// Sabor na visão do admin (inclui desativados).
export interface SaborAdmin extends Sabor {
  ativo: boolean
}

// Bebida na visão do admin (inclui desativadas).
export interface Bebida {
  id: number
  nome: string
  /** "12.00": formate com formatPrice. */
  preco: string
  ativo: boolean
  /** Versão da foto (use em bebidaFotoUrl) ou null quando não há foto. */
  fotoVersao: number | null
}

export interface BebidasAdmin {
  /** Chave geral: desligada, o app não oferece bebidas. */
  vendaAtiva: boolean
  bebidas: Bebida[]
}

export type TipoFoto = 'image/png' | 'image/jpeg' | 'image/webp'

// Marca e aparência (editáveis no painel). Cores em #rrggbb; ausente = padrão do tema.
export type ChaveCor = 'fundo' | 'texto' | 'cartao' | 'primaria' | 'destaque' | 'textoSecundario' | 'borda'
export type TemaCores = Partial<Record<ChaveCor, string>>
export type TemaCoresAdmin = TemaCores & { barraLateral?: string }

export interface Cores {
  publico?: { claro?: TemaCores; escuro?: TemaCores }
  admin?: { claro?: TemaCoresAdmin; escuro?: TemaCoresAdmin }
}

export interface Marca {
  nome: string
  /** Versão da logo (use em logoUrl) ou null quando não há logo. */
  logoVersao: number | null
  /** Versão da logo do modo escuro, ou null (o modo escuro usa a logo normal). */
  logoEscuraVersao: number | null
  /** null = tema padrão. */
  cores: Cores | null
}

/** Mensagens de erro do formulário de pedido, por campo. */
export type Erros = Record<string, string>;
export type Quando = "pronto" | "agendar";
export type ModoSabores = "misto" | "quantidades" | "selecao";
