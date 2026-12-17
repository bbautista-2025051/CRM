-- Project statuses: ON_HOLD, IN_PROGRESS, COMPLETED, CANCELLED (ACTIVE migrates to IN_PROGRESS)
ALTER TYPE "ProjectStatus" RENAME TO "ProjectStatus_old";
CREATE TYPE "ProjectStatus" AS ENUM ('ON_HOLD', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
ALTER TABLE "projects" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "projects" ALTER COLUMN "status" TYPE "ProjectStatus" USING (
  CASE "status"::text
    WHEN 'ACTIVE' THEN 'IN_PROGRESS'
    ELSE "status"::text
  END
)::"ProjectStatus";
ALTER TABLE "projects" ALTER COLUMN "status" SET DEFAULT 'IN_PROGRESS';
DROP TYPE "ProjectStatus_old";

-- Task contractor fields
ALTER TABLE "project_tasks" ADD COLUMN "contractor_name" VARCHAR(160);
ALTER TABLE "project_tasks" ADD COLUMN "is_external_contractor" BOOLEAN NOT NULL DEFAULT false;

-- Task comments
ALTER TABLE "project_comments" ADD COLUMN "task_id" UUID;
ALTER TABLE "project_comments" ADD CONSTRAINT "project_comments_task_id_fkey"
  FOREIGN KEY ("task_id") REFERENCES "project_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "project_comments_task_id_created_at_idx" ON "project_comments"("task_id", "created_at");

-- Ticket notifications
ALTER TABLE "notifications" ALTER COLUMN "task_id" DROP NOT NULL;
ALTER TABLE "notifications" ADD COLUMN "ticket_id" UUID;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_ticket_id_fkey"
  FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
