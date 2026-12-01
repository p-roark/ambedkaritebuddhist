-- Election Commissioners complete an election with an internal note
-- (status becomes 'completed'; visible to admins and Commissioners only).
ALTER TABLE "Election" ADD COLUMN "completedAt" TEXT;
ALTER TABLE "Election" ADD COLUMN "completedBy" TEXT;
ALTER TABLE "Election" ADD COLUMN "completionNote" TEXT;
