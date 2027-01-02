-- Chave para ligar e desligar a venda do congelado sem apagar os preços
ALTER TABLE "Configuracao" ADD COLUMN "vendaCongeladoAtiva" BOOLEAN NOT NULL DEFAULT false;

-- Quem já tinha preços cadastrados continua vendendo
UPDATE "Configuracao" SET "vendaCongeladoAtiva" = true WHERE "valorCongeladoAcimaDe100" IS NOT NULL;
