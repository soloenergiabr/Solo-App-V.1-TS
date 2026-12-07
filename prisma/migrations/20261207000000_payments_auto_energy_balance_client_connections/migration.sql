-- Pagamento confirmado automaticamente (webhook / carimbo de pago / fatura seguinte)
ALTER TABLE "energy_bill" ADD COLUMN "paymentSource" TEXT;

-- Balanço energético do ciclo de leitura
ALTER TABLE "energy_bill" ADD COLUMN "selfConsumptionKwh" DECIMAL(14,4);
ALTER TABLE "energy_bill" ADD COLUMN "realSavings" DECIMAL(14,2);
ALTER TABLE "energy_bill" ADD COLUMN "energyBalance" JSONB;

-- Conexão Enel feita pelo próprio cliente (aguarda aprovação do admin)
ALTER TABLE "faturapi_connection" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE "faturapi_connection" ADD COLUMN "reviewedAt" TIMESTAMP(3);
