-- Files attached to an email to members (Dashboard → Email Members).
-- JSON list of { id, name, type, size }; the file text lives in R2 under email-attachments/<id>.
ALTER TABLE "MemberEmail" ADD COLUMN "attachments" TEXT NOT NULL DEFAULT '[]';
