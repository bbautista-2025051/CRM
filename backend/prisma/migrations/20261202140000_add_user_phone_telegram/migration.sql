-- Teléfono y vinculación con Telegram para cada usuario del CRM.
ALTER TABLE "users" ADD COLUMN "phone" VARCHAR(40);
ALTER TABLE "users" ADD COLUMN "telegram_chat_id" VARCHAR(40);
ALTER TABLE "users" ADD COLUMN "telegram_linked_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "users_telegram_chat_id_key" ON "users"("telegram_chat_id");
