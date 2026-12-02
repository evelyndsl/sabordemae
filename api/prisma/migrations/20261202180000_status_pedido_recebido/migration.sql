-- Status automático dos pedidos agendados pagos com dinheiro ou cartão
ALTER TYPE "StatusPedido" ADD VALUE 'PEDIDO_RECEBIDO' AFTER 'AGUARDANDO';

-- Quando o pedido passou sozinho para "pedido recebido" (garante que isso aconteça uma única vez)
ALTER TABLE "Pedido" ADD COLUMN "recebidoEm" TIMESTAMP(3);
