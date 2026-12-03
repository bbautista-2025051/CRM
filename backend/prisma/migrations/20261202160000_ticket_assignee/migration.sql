-- Cada ticket debe tener un responsable asignado.
-- Los tickets existentes se asignan al responsable (owner) de su venta.
ALTER TABLE "tickets" ADD COLUMN "assignee_id" UUID;

UPDATE "tickets"
SET "assignee_id" = "sales"."owner_id"
FROM "sales"
WHERE "tickets"."sale_id" = "sales"."id";

ALTER TABLE "tickets" ALTER COLUMN "assignee_id" SET NOT NULL;

CREATE INDEX "tickets_assignee_id_idx" ON "tickets"("assignee_id");

ALTER TABLE "tickets"
    ADD CONSTRAINT "tickets_assignee_id_fkey"
    FOREIGN KEY ("assignee_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
