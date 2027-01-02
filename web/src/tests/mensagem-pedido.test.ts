import { describe, expect, it } from "vitest";
import { formatDateTime } from "@/lib/format";
import { mensagemAcompanharPedido } from "@/lib/mensagem-pedido";
import { salvarConsentimento } from "@/lib/consentimento";
import {
  apagarUltimoPedido,
  carregarUltimoPedido,
  salvarUltimoPedido,
  ULTIMO_PEDIDO_KEY,
} from "@/lib/ultimo-pedido";
import type { Pedido } from "@/types/types";

const base: Pedido = {
  codigo: "XDAS456A",
  status: "EM_PRODUCAO",
  nomeCliente: "Evelyn Lacerda",
  preparo: "FRITO",
  tipoEntrega: "ENTREGA",
  endereco: "Rua A",
  numero: "10",
  bairro: "Centro",
  pontoReferencia: null,
  observacao: null,
  enderecoRetirada: null,
  horarioAgendado: null,
  tempoPreparoMin: null,
  previsaoEm: null,
  formaPagamento: "DINHEIRO",
  troco: { precisa: true, para: "110.00" },
  instrucaoPix: null,
  quantidadeTotal: 110,
  subtotal: "99.00",
  taxaEntrega: "5.00",
  total: "104.00",
  cupom: null,
  desconto: "0.00",
  bebidas: [{ nome: "Coca cola 2l zero", quantidade: 1, valorUnitario: "10.00", valor: "10.00" }],
  totalBebidas: "10.00",
  criadoEm: "2026-12-09T12:00:00Z",
  itens: [],
};

describe("mensagemAcompanharPedido", () => {
  it("entrega, misto, bebida, taxa e troco", () => {
    expect(mensagemAcompanharPedido(base)).toBe(
      [
        "SABOR DE MÃE",
        "Código do pedido: XDAS456A",
        "",
        "Cliente: Evelyn Lacerda",
        "Quantidade: 110 unidades",
        "Sabores: Misto",
        "Bebidas:",
        "- 1x Coca cola 2l zero",
        "",
        "Endereço:",
        "- Rua A, 10 - Centro",
        "Taxa de entrega: R$5,00",
        "Valor: R$104,00 - Dinheiro (troco para R$110,00)",
        "",
        "Acompanhe seu pedido no link abaixo:",
        "sabordemae.app.br/pedido/XDAS456A",
      ].join("\n"),
    );
  });

  it("pedido agendado mostra data e hora entre o endereço e a taxa", () => {
    const iso = "2026-12-10T19:30:00.000Z";
    const msg = mensagemAcompanharPedido({ ...base, horarioAgendado: iso });
    expect(msg).toContain(
      `- Rua A, 10 - Centro\nAgendado para: ${formatDateTime(iso)}\nTaxa de entrega`,
    );
    expect(mensagemAcompanharPedido(base)).not.toContain("Agendado");
  });

  it("entrega com ponto de referência", () => {
    const msg = mensagemAcompanharPedido({ ...base, pontoReferencia: "Portão azul" });
    expect(msg).toContain("Endereço:\n- Rua A, 10 - Centro\n- Ref: Portão azul\n");
    expect(mensagemAcompanharPedido(base)).not.toContain("Ref:");
  });

  it("lista bebidas, uma por linha", () => {
    const msg = mensagemAcompanharPedido({
      ...base,
      bebidas: [
        { nome: "Coca", quantidade: 2, valorUnitario: "10.00", valor: "20.00" },
        { nome: "Guaraná", quantidade: 1, valorUnitario: "8.00", valor: "8.00" },
      ],
    });
    expect(msg).toContain("Bebidas:\n- 2x Coca\n- 1x Guaraná\n");
  });

  it("sabor único 'Misto' vai sem quantidade", () => {
    const msg = mensagemAcompanharPedido({
      ...base,
      itens: [{ sabor: "Misto", quantidade: 100 }],
    });
    expect(msg).toContain("Sabores: Misto\n");
  });

  it("retirada sem taxa nem bebida, sabores com e sem quantidade", () => {
    const msg = mensagemAcompanharPedido(
      {
        ...base,
        tipoEntrega: "RETIRADA",
        taxaEntrega: "0.00",
        bebidas: [],
        formaPagamento: "PIX",
        troco: null,
        itens: [
          { sabor: "Frango", quantidade: 50 },
          { sabor: "Queijo", quantidade: null },
        ],
      },
      "Rua B, 20",
    );
    expect(msg).toContain("Sabores:\n- 50x Frango\n- Queijo\n");
    expect(msg).toContain("Retirada:\n- Rua B, 20\n");
    expect(msg).toContain("Valor: R$104,00 - Pix\n");
    expect(msg).not.toContain("Taxa de entrega");
    expect(msg).not.toContain("Bebidas");
  });
});

function memoria() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("último pedido", () => {
  it("só guarda com consentimento", () => {
    const s = memoria();
    salvarUltimoPedido("XDAS456A", s);
    expect(s.getItem(ULTIMO_PEDIDO_KEY)).toBeNull();
    salvarConsentimento("aceito", s);
    salvarUltimoPedido("XDAS456A", s);
    expect(carregarUltimoPedido(s)).toBe("XDAS456A");
    salvarConsentimento("recusado", s);
    expect(carregarUltimoPedido(s)).toBeNull();
  });

  it("ignora valor inválido e apaga", () => {
    const s = memoria();
    salvarConsentimento("aceito", s);
    s.setItem(ULTIMO_PEDIDO_KEY, "<script>");
    expect(carregarUltimoPedido(s)).toBeNull();
    salvarUltimoPedido("XDAS456A", s);
    apagarUltimoPedido(s);
    expect(carregarUltimoPedido(s)).toBeNull();
  });
});
