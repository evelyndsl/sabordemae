import type { Cupom, CupomAdmin, FormaPagamento, StatusPedido, TipoEntrega } from "@/types/types";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export const preparoLabels = { FRITO: 'Frito', CONGELADO: 'Congelado' } as const

export const formatPrice = (value: number | string) =>
  brl.format(typeof value === "string" ? parseFloat(value) : value);

/** "10% de desconto (até R$ 20,00)" ou "R$ 5,00 de desconto". */
export const textoCupom = (cupom: Cupom) => {
  if (cupom.tipoDesconto !== "PERCENTUAL") return `${formatPrice(cupom.valor)} de desconto`;
  const teto = cupom.descontoMaximo ? ` (até ${formatPrice(cupom.descontoMaximo)})` : "";
  return `${Number(cupom.valor).toLocaleString("pt-BR")}% de desconto${teto}`;
};

const diaBR = (iso: string) => iso.split("-").reverse().join("/");

/** Validade mostrada no painel. */
export const textoValidadeCupom = (c: CupomAdmin) => {
  if (c.tipo === "UNICO") return "uso único";
  if (c.tipo === "EXCLUSIVO") return "uso exclusivo";
  return `de ${diaBR(c.inicio ?? "")} a ${diaBR(c.fim ?? "")}, um uso por cliente`;
};

/** Situação do cupom no painel, no dia informado (AAAA-MM-DD). */
export function situacaoCupom(c: CupomAdmin, hoje: string) {
  if (c.tipo !== "PERIODO" && c.usos > 0) return "Usado";
  if (c.fim && hoje > c.fim) return "Expirado";
  if (!c.ativo) return "Desativado";
  if (c.inicio && hoje < c.inicio) return "Agendado";
  return "Ativo";
}

// Numerais romanos até 39 ("Rua XV de Novembro", "João Paulo II").
const NUMERAL_ROMANO = /^(?=[ivx]{2})x{0,3}(ix|iv|v?i{0,3})$/i;

/**
 * "MARIA da SILVA" -> "Maria Da Silva": inicial maiúscula e o resto minúsculo, como quer que o cliente digite.
 * Ficam em maiúsculo os numerais romanos e as siglas de rodovia ("BR-376").
 * Trechos que começam com número ("10B") ficam como foram digitados.
 */
export const capitalizarPalavras = (texto: string) =>
  texto.replace(/(^|[\s\-/(])(\p{L}[^\s\-/()]*)/gu, (_, antes: string, palavra: string, inicio: number) => {
    const rodovia = /^(br|pr)$/i.test(palavra) && /^[\s-]?\d/.test(texto.slice(inicio + antes.length + palavra.length));
    if (rodovia || NUMERAL_ROMANO.test(palavra)) return antes + palavra.toLocaleUpperCase("pt-BR");
    // A segunda regra cobre "D'Ávila".
    return antes + palavra
      .toLocaleLowerCase("pt-BR")
      .replace(/^(\p{L}['’])?(\p{L})/u, (_, prefixo: string = "", letra: string) =>
        prefixo.toLocaleUpperCase("pt-BR") + letra.toLocaleUpperCase("pt-BR"),
      );
  });

/** "Rua das Flores, 123 - Centro". Pedidos antigos (sem número/bairro) mostram só o endereço. */
export function textoEndereco(p: {
  endereco: string | null;
  numero?: string | null;
  bairro?: string | null;
}) {
  const rua = [p.endereco, p.numero].filter(Boolean).join(", ");
  return [rua, p.bairro].filter(Boolean).join(" - ");
}

/** "Troco para R$ 100,00" ou "Não precisa de troco"; null quando o pagamento não é em dinheiro. */
export function textoTroco(
  troco: { precisa: boolean; para: string | null } | null,
) {
  if (!troco) return null;
  return troco.precisa && troco.para
    ? `Troco para ${formatPrice(troco.para)}`
    : "Não precisa de troco";
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

// Data local no formato AAAA-MM-DD (o que a API espera em ?de= e ?ate=).
export type Periodo = "dia" | "semana" | "mes" | "todos";

const isoUTC = (d: Date) => d.toISOString().slice(0, 10);

/** Intervalo [de, ate] (AAAA-MM-DD) do período que contém o dia dado. Semana de segunda a domingo. */
export function intervaloDoPeriodo(
  periodo: Periodo,
  diaISO: string,
): { de?: string; ate?: string } {
  if (periodo === "todos" || !diaISO) return {};
  const [a, m, d] = diaISO.split("-").map(Number);
  if (periodo === "dia") return { de: diaISO, ate: diaISO };
  if (periodo === "mes")
    return {
      de: isoUTC(new Date(Date.UTC(a, m - 1, 1))),
      ate: isoUTC(new Date(Date.UTC(a, m, 0))),
    };
  const dia = new Date(Date.UTC(a, m - 1, d));
  const desdeSegunda = (dia.getUTCDay() + 6) % 7;
  const segunda = new Date(Date.UTC(a, m - 1, d - desdeSegunda));
  const domingo = new Date(Date.UTC(a, m - 1, d - desdeSegunda + 6));
  return { de: isoUTC(segunda), ate: isoUTC(domingo) };
}

export function todayISO() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Valor para <input type="datetime-local"> (horário local, sem fuso).
export function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Só dígitos, sem o DDI 55 do Brasil. O 55 sai quando o valor começa com "+" ou quando o número tem
 * 13 dígitos (55 + DDD + 9 dígitos). Fora disso o 55 é o DDD de verdade (RS) e é mantido:
 * o tamanho sozinho não diz se foi digitado ou colado, então o tratamento mais agressivo fica em telefoneColado().
 */
export function normalizarTelefone(value: string) {
  const d = value.replace(/\D/g, "");
  if (!d.startsWith("55")) return d;
  const comMais = /^[^\d+]*\+/.test(value);
  return comMais || d.length === 13 ? d.slice(2) : d;
}

/**
 * Telefone vindo de um "colar": tira o DDI 55 (com ou sem "+", com 12 ou 13 dígitos) e, se o celular veio
 * sem o 9 depois do DDD (10 dígitos), acrescenta o 9. Fixo (começa com 2 a 5 depois do DDD) não é alterado.
 * Só vale para colagem: ao digitar, 10 dígitos são apenas um número ainda incompleto.
 */
export function telefoneColado(texto: string) {
  let d = texto.replace(/\D/g, "");
  if (d.startsWith("55") && (/^[^\d+]*\+/.test(texto) || d.length >= 12))
    d = d.slice(2);
  if (d.length === 10 && !/[2-5]/.test(d[2]))
    d = `${d.slice(0, 2)}9${d.slice(2)}`;
  return d;
}

/** Celular brasileiro: DDD + 9 + 8 dígitos. */
export const telefoneValido = (value: string) =>
  /^[1-9][1-9]9\d{8}$/.test(normalizarTelefone(value));

export function formatPhone(value: string) {
  const d = normalizarTelefone(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10)
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const statusLabels: Record<StatusPedido, string> = {
  PEDIDO_RECEBIDO: "Pedido recebido",
  AGUARDANDO_PAGAMENTO: "Aguardando pagamento",
  PAGAMENTO_APROVADO: "Pagamento aprovado",
  AGUARDANDO: "Aguardando",
  EM_PRODUCAO: "Em produção",
  EM_ROTA_ENTREGA: "Em rota de entrega",
  PRONTO_RETIRADA: "Pronto para retirada",
  FINALIZADO: "Finalizado",
};

export const allStatuses = Object.keys(statusLabels) as StatusPedido[];

type PedidoFluxo = {
  tipoEntrega: TipoEntrega;
  formaPagamento: FormaPagamento;
  status: StatusPedido;
};

// Etapas do pedido (mesmas regras da API):
// - todos começam em "pedido recebido" (a API muda sozinha para a etapa seguinte);
// - Pix passa por "aguardando pagamento" e "pagamento aprovado" antes de "aguardando";
// - entrega não tem "pronto para retirada" e retirada não tem "em rota".
export function statusFlow(pedido: PedidoFluxo): StatusPedido[] {
  const pagamento: StatusPedido[] =
    pedido.formaPagamento === "PIX"
      ? ["AGUARDANDO_PAGAMENTO", "PAGAMENTO_APROVADO"]
      : [];
  const flow: StatusPedido[] = [
    "PEDIDO_RECEBIDO",
    ...pagamento,
    "AGUARDANDO",
    "EM_PRODUCAO",
    pedido.tipoEntrega === "ENTREGA" ? "EM_ROTA_ENTREGA" : "PRONTO_RETIRADA",
    "FINALIZADO",
  ];
  // Pedidos antigos podem estar num status que não existe no fluxo.
  return flow.includes(pedido.status) ? flow : [pedido.status, ...flow];
}

export function nextStatus(pedido: PedidoFluxo): StatusPedido | null {
  const flow = statusFlow(pedido);
  const i = flow.indexOf(pedido.status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

// Pedido sem horário agendado ("para quando ficar pronto").
export const QUANDO_PRONTO = "Assim que ficar pronto";

export const tipoLabels: Record<TipoEntrega, string> = {
  ENTREGA: "Entrega",
  RETIRADA: "Retirada",
};

export const paymentLabels: Record<FormaPagamento, string> = {
  DINHEIRO: "Dinheiro",
  CARTAO: "Cartão",
  PIX: "Pix",
};

// Valores digitados em reais ("13,50" ou "13.5"). Retorna null se não for um número.
export function parseMoney(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const hasMaxTwoDecimals = (n: number) =>
  Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

// "13.00" (API) -> "13,00" (campo de edição)
export const moneyToInput = (v: string) => v.replace(".", ",");

export const tipoPixLabels = {
  CPF: "CPF",
  CNPJ: "CNPJ",
  TELEFONE: "Telefone",
  ALEATORIA: "Chave aleatória",
} as const;

// Itens do pedido: "20 un." ou, quando o cliente só escolheu o sabor, "a dividir" (a loja divide as unidades).
export const formatQtdItem = (quantidade: number | null) =>
  quantidade === null ? "a dividir" : `${quantidade} un.`;
export const temItemADividir = (itens: { quantidade: number | null }[]) =>
  itens.some((i) => i.quantidade === null);

/** Painel: quanto vai de cada sabor quando o cliente só os escolheu. null quando não há o que dividir. */
export function notaDivisao(
  total: number,
  itens: { quantidade: number | null }[],
) {
  if (!itens.length || !itens.every((i) => i.quantidade === null)) return null;
  if (itens.length === 1) return `São ${total} unidades do mesmo sabor.`;
  const cada = Math.floor(total / itens.length);
  const sobra = total % itens.length;
  const base = `São ${cada} de cada sabor`;
  if (!sobra) return `${base}.`;
  return `${base}, e ${sobra === 1 ? "sobra 1 unidade" : `sobram ${sobra} unidades`} para distribuir.`;
}
