-- Pausa de entrega em parte do dia: horário inicial e final (nulos = desde o começo / até o fim do dia)
ALTER TABLE "Configuracao" ADD COLUMN "entregaSuspensaDe" VARCHAR(5);
ALTER TABLE "Configuracao" ADD COLUMN "entregaSuspensaAte" VARCHAR(5);
