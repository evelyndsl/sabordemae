-- Quando o cupom foi desativado: 30 dias depois ele é apagado
ALTER TABLE "Cupom" ADD COLUMN "desativadoEm" TIMESTAMP(3);

-- Para os que já estavam desativados, o prazo começa agora
UPDATE "Cupom" SET "desativadoEm" = CURRENT_TIMESTAMP WHERE "ativo" = false;

-- Cupom usado também pode ser apagado: o pedido guarda o código e o desconto
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_cupomId_fkey";
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_cupomId_fkey" FOREIGN KEY ("cupomId") REFERENCES "Cupom"("id") ON DELETE SET NULL ON UPDATE CASCADE;
