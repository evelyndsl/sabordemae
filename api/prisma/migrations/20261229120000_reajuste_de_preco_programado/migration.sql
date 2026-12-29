-- Tabela de preços programada para começar a valer numa data
CREATE TABLE "ReajustePreco" (
    "id" SERIAL NOT NULL,
    "aPartirDe" VARCHAR(10) NOT NULL,
    "faixas" JSONB NOT NULL,
    "valorUnidadeAcimaDe100" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "ReajustePreco_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReajustePreco_aPartirDe_key" ON "ReajustePreco"("aPartirDe");
