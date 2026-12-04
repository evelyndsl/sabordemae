import { useEffect, useState } from "react";
import { TicketPercent, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { normalizarTelefone, telefoneValido, textoCupom } from "@/lib/format";
import type { Cupom } from "@/types/types";

interface CampoCupomProps {
  cupom: Cupom | null;
  setCupom: (cupom: Cupom | null) => void;
  telefone: string;
}

/** Código do cupom no resumo do pedido: aplicar e remover. A API confere de novo ao criar o pedido. */
const CampoCupom = ({ cupom, setCupom, telefone }: CampoCupomProps) => {
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const celular = telefoneValido(telefone) ? normalizarTelefone(telefone) : undefined;
  const aplicado = cupom?.codigo;

  async function aplicar() {
    if (!codigo.trim() || aplicando) return;
    setAplicando(true);
    setErro("");
    try {
      setCupom(await api.validarCupom(codigo.trim(), celular));
      setCodigo("");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível aplicar o cupom.");
    } finally {
      setAplicando(false);
    }
  }

  // Cupom aplicado antes de informar (ou antes de trocar) o telefone: confere o uso por cliente.
  useEffect(() => {
    if (!aplicado || !celular) return;
    let atual = true;
    api.validarCupom(aplicado, celular).catch((err) => {
      // Falha de conexão ou limite de tentativas não tira o cupom: o envio do pedido confere de novo.
      if (!atual || !(err instanceof ApiError) || err.status !== 400) return;
      setCupom(null);
      setErro(err.message);
    });
    return () => {
      atual = false;
    };
  }, [aplicado, celular, setCupom]);

  return (
    <div className="coupon">
      {cupom ? (
        <div className="coupon__applied" role="status">
          <TicketPercent className="size-4 shrink-0" />
          <p>
            <b>{cupom.codigo}</b> aplicado: {textoCupom(cupom)}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCupom(null)}>
            <Trash2 /> Remover
          </Button>
        </div>
      ) : (
        <>
          <label htmlFor="cupom" className="coupon__label">
            Cupom de desconto
          </label>
          <div className="coupon__form">
            <Input
              id="cupom"
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value.toUpperCase());
                setErro("");
              }}
              // Enter aplica o cupom, sem enviar o pedido.
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void aplicar();
              }}
              maxLength={30}
              placeholder="Digite o código"
              autoComplete="off"
              aria-invalid={erro ? true : undefined}
              aria-describedby={erro ? "cupom-erro" : undefined}
              className="h-9"
            />
            <Button
              type="button"
              variant="outline"
              className="h-9"
              disabled={!codigo.trim() || aplicando}
              onClick={() => void aplicar()}
            >
              {aplicando ? "Aplicando..." : "Aplicar"}
            </Button>
          </div>
        </>
      )}
      {erro && (
        <p id="cupom-erro" role="alert" className="coupon__error">
          {erro}
        </p>
      )}
    </div>
  );
};

export default CampoCupom;
