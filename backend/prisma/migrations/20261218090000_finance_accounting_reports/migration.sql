-- Finance: accounting accounts, invoice type/line data, expense detail and reports support
CREATE TYPE "InvoiceType" AS ENUM ('SALE', 'PURCHASE');
CREATE TYPE "ItemKind" AS ENUM ('GOOD', 'SERVICE');
CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE');

CREATE TABLE "accounting_accounts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "type" "AccountType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "accounting_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "accounting_accounts_code_key" ON "accounting_accounts"("code");
CREATE INDEX "accounting_accounts_type_idx" ON "accounting_accounts"("type");

ALTER TABLE "invoices"
    ADD COLUMN "type" "InvoiceType" NOT NULL DEFAULT 'SALE',
    ADD COLUMN "item_kind" "ItemKind" NOT NULL DEFAULT 'SERVICE',
    ADD COLUMN "accounting_account_id" UUID,
    ADD COLUMN "quantity" DECIMAL(12,2) NOT NULL DEFAULT 1,
    ADD COLUMN "unit_price" DECIMAL(14,2) NOT NULL DEFAULT 0;

UPDATE "invoices" SET "unit_price" = "subtotal" WHERE "unit_price" = 0;

CREATE INDEX "invoices_type_idx" ON "invoices"("type");
CREATE INDEX "invoices_accounting_account_id_idx" ON "invoices"("accounting_account_id");

ALTER TABLE "invoices"
    ADD CONSTRAINT "invoices_accounting_account_id_fkey"
    FOREIGN KEY ("accounting_account_id") REFERENCES "accounting_accounts"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "expenses"
    ADD COLUMN "item_kind" "ItemKind" NOT NULL DEFAULT 'SERVICE',
    ADD COLUMN "accounting_account_id" UUID,
    ADD COLUMN "quantity" DECIMAL(12,2) NOT NULL DEFAULT 1,
    ADD COLUMN "unit_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN "tax" DECIMAL(14,2) NOT NULL DEFAULT 0;

UPDATE "expenses" SET "unit_price" = "amount" WHERE "unit_price" = 0;

CREATE INDEX "expenses_accounting_account_id_idx" ON "expenses"("accounting_account_id");

ALTER TABLE "expenses"
    ADD CONSTRAINT "expenses_accounting_account_id_fkey"
    FOREIGN KEY ("accounting_account_id") REFERENCES "accounting_accounts"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "accounting_accounts" ("id", "code", "name", "type") VALUES
  ('a1000000-0000-4000-8000-000000000001', '1101', 'Caja y bancos', 'ASSET'),
  ('a1000000-0000-4000-8000-000000000002', '1102', 'Cuentas por cobrar', 'ASSET'),
  ('a1000000-0000-4000-8000-000000000003', '1201', 'Inventario', 'ASSET'),
  ('a1000000-0000-4000-8000-000000000004', '1501', 'Mobiliario y equipo', 'ASSET'),
  ('a1000000-0000-4000-8000-000000000005', '2101', 'Cuentas por pagar', 'LIABILITY'),
  ('a1000000-0000-4000-8000-000000000006', '2201', 'IVA por pagar', 'LIABILITY'),
  ('a1000000-0000-4000-8000-000000000007', '3101', 'Capital', 'EQUITY'),
  ('a1000000-0000-4000-8000-000000000008', '3201', 'Resultados acumulados', 'EQUITY'),
  ('a1000000-0000-4000-8000-000000000009', '4101', 'Ingresos por ventas', 'INCOME'),
  ('a1000000-0000-4000-8000-00000000000a', '4102', 'Ingresos por servicios', 'INCOME'),
  ('a1000000-0000-4000-8000-00000000000b', '5101', 'Costo de ventas', 'EXPENSE'),
  ('a1000000-0000-4000-8000-00000000000c', '6101', 'Gastos operativos', 'EXPENSE'),
  ('a1000000-0000-4000-8000-00000000000d', '6201', 'Gastos administrativos', 'EXPENSE')
ON CONFLICT ("code") DO NOTHING;
