-- Módulo financiero administrativo
CREATE TYPE "InvoiceStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID');
CREATE TYPE "PayableStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID');
CREATE TYPE "TaxStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'VOID');
CREATE TYPE "TaxType" AS ENUM ('IVA', 'ISR', 'RETENTION', 'OTHER');
CREATE TYPE "ExpenseKind" AS ENUM ('OPERATIONAL', 'ADMINISTRATIVE');

CREATE TABLE "invoices" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "number" VARCHAR(40) NOT NULL,
  "client_id" UUID,
  "company_id" UUID,
  "project_id" UUID,
  "sale_id" UUID,
  "issue_date" DATE NOT NULL,
  "due_date" DATE NOT NULL,
  "description" TEXT,
  "subtotal" DECIMAL(14,2) NOT NULL,
  "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 12,
  "tax" DECIMAL(14,2) NOT NULL,
  "total" DECIMAL(14,2) NOT NULL,
  "status" "InvoiceStatus" NOT NULL DEFAULT 'PENDING',
  "notes" TEXT,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "invoices_number_key" ON "invoices"("number");
CREATE UNIQUE INDEX "invoices_sale_id_key" ON "invoices"("sale_id");
CREATE INDEX "invoices_status_idx" ON "invoices"("status");
CREATE INDEX "invoices_issue_date_idx" ON "invoices"("issue_date");
CREATE INDEX "invoices_due_date_idx" ON "invoices"("due_date");
CREATE INDEX "invoices_client_id_idx" ON "invoices"("client_id");
CREATE INDEX "invoices_project_id_idx" ON "invoices"("project_id");
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "invoice_payments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "invoice_id" UUID NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "date" DATE NOT NULL,
  "method" VARCHAR(60),
  "reference" VARCHAR(120),
  "notes" TEXT,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "invoice_payments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "invoice_payments_invoice_id_idx" ON "invoice_payments"("invoice_id");
CREATE INDEX "invoice_payments_date_idx" ON "invoice_payments"("date");
ALTER TABLE "invoice_payments" ADD CONSTRAINT "invoice_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "payables" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "supplier" VARCHAR(180) NOT NULL,
  "concept" VARCHAR(200) NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "description" TEXT,
  "registered_at" DATE NOT NULL DEFAULT CURRENT_DATE,
  "due_date" DATE NOT NULL,
  "total" DECIMAL(14,2) NOT NULL,
  "status" "PayableStatus" NOT NULL DEFAULT 'PENDING',
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payables_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payables_status_idx" ON "payables"("status");
CREATE INDEX "payables_due_date_idx" ON "payables"("due_date");
CREATE INDEX "payables_supplier_idx" ON "payables"("supplier");

CREATE TABLE "payable_payments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "payable_id" UUID NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "date" DATE NOT NULL,
  "method" VARCHAR(60),
  "reference" VARCHAR(120),
  "notes" TEXT,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payable_payments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payable_payments_payable_id_idx" ON "payable_payments"("payable_id");
CREATE INDEX "payable_payments_date_idx" ON "payable_payments"("date");
ALTER TABLE "payable_payments" ADD CONSTRAINT "payable_payments_payable_id_fkey" FOREIGN KEY ("payable_id") REFERENCES "payables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "project_costs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "project_id" UUID NOT NULL,
  "description" VARCHAR(200) NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "date" DATE NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "notes" TEXT,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "project_costs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "project_costs_project_id_idx" ON "project_costs"("project_id");
CREATE INDEX "project_costs_date_idx" ON "project_costs"("date");
ALTER TABLE "project_costs" ADD CONSTRAINT "project_costs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "expenses" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" "ExpenseKind" NOT NULL DEFAULT 'OPERATIONAL',
  "name" VARCHAR(180) NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "description" TEXT,
  "supplier" VARCHAR(180),
  "date" DATE NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "frequency" VARCHAR(40),
  "project_id" UUID,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "expenses_kind_idx" ON "expenses"("kind");
CREATE INDEX "expenses_date_idx" ON "expenses"("date");
CREATE INDEX "expenses_project_id_idx" ON "expenses"("project_id");
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "tax_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "type" "TaxType" NOT NULL,
  "period" VARCHAR(20) NOT NULL,
  "taxable_base" DECIMAL(14,2) NOT NULL,
  "rate" DECIMAL(5,2),
  "amount" DECIMAL(14,2) NOT NULL,
  "due_date" DATE NOT NULL,
  "status" "TaxStatus" NOT NULL DEFAULT 'PENDING',
  "paid_date" DATE,
  "notes" TEXT,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tax_records_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "tax_records_status_idx" ON "tax_records"("status");
CREATE INDEX "tax_records_due_date_idx" ON "tax_records"("due_date");
