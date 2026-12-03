-- "Pedido recebido" passa a ser o status inicial de todos os pedidos
ALTER TABLE "Pedido" ALTER COLUMN "status" SET DEFAULT 'PEDIDO_RECEBIDO';

-- Quando o pagamento Pix foi aprovado (base para passar sozinho para "aguardando")
ALTER TABLE "Pedido" ADD COLUMN "pagamentoAprovadoEm" TIMESTAMP(3);

-- No fluxo antigo "pedido recebido" vinha depois de "aguardando"; no novo vem antes
UPDATE "Pedido" SET "status" = 'AGUARDANDO' WHERE "status" = 'PEDIDO_RECEBIDO';
