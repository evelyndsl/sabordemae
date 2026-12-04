-- Teto em reais do desconto percentual (nulo = sem teto: cupons em reais e os criados antes desta regra)
ALTER TABLE "Cupom" ADD COLUMN "descontoMaximo" DECIMAL(10,2);
