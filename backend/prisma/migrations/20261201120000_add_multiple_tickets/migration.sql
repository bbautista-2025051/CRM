-- Los tickets pasan a ser entidades independientes: una venta puede tener
-- varios tickets, cada uno con su número, etapa, comentarios y archivos.

CREATE SEQUENCE IF NOT EXISTS "ticket_number_seq" START WITH 1 INCREMENT BY 1;

CREATE TABLE "tickets" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "ticket_number" VARCHAR(60) NOT NULL,
    "stage" "TicketStage" NOT NULL DEFAULT 'IN_PROGRESS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tickets_ticket_number_key" ON "tickets"("ticket_number");
CREATE INDEX "tickets_sale_id_idx" ON "tickets"("sale_id");

ALTER TABLE "tickets"
    ADD CONSTRAINT "tickets_sale_id_fkey"
    FOREIGN KEY ("sale_id") REFERENCES "sales"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- Se conserva el ticket existente de cada venta como primer ticket.
INSERT INTO "tickets" (
    "id",
    "sale_id",
    "ticket_number",
    "stage",
    "created_at",
    "updated_at"
)
SELECT
    gen_random_uuid(),
    "id",
    "ticket_number",
    COALESCE("ticket_stage", 'IN_PROGRESS'),
    "created_at",
    "updated_at"
FROM "sales"
WHERE "ticket_number" IS NOT NULL;

-- El consecutivo continúa después del último ticket existente para evitar
-- colisiones con los números ya asignados.
SELECT setval(
    'ticket_number_seq',
    GREATEST(
        COALESCE((
            SELECT MAX(regexp_replace("ticket_number", '^TK-', '')::integer)
            FROM "tickets"
            WHERE "ticket_number" ~ '^TK-[0-9]+$'
        ), 0),
        0
    ) + 1,
    false
);

-- Cada comentario/archivo pertenece al ticket desde el que se creó.
-- Los comentarios anteriores quedan asociados al primer ticket de su venta.
ALTER TABLE "sale_comments" ADD COLUMN "ticket_id" UUID;
ALTER TABLE "sale_files" ADD COLUMN "ticket_id" UUID;

UPDATE "sale_comments" AS c
SET "ticket_id" = t."id"
FROM "tickets" AS t
WHERE t."sale_id" = c."sale_id";

UPDATE "sale_files" AS f
SET "ticket_id" = t."id"
FROM "tickets" AS t
WHERE t."sale_id" = f."sale_id";

CREATE INDEX "sale_comments_ticket_id_created_at_idx"
    ON "sale_comments"("ticket_id", "created_at");
CREATE INDEX "sale_files_ticket_id_idx" ON "sale_files"("ticket_id");

ALTER TABLE "sale_comments"
    ADD CONSTRAINT "sale_comments_ticket_id_fkey"
    FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sale_files"
    ADD CONSTRAINT "sale_files_ticket_id_fkey"
    FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
