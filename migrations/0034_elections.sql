-- Board election self-nominations (Dashboard → Elections, /elections, /elections/review).

-- Approved voters' list: only flagged members can nominate themselves.
ALTER TABLE "User" ADD COLUMN "approvedVoter" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "approvedVoterAt" TEXT;
ALTER TABLE "User" ADD COLUMN "approvedVoterBy" TEXT;

-- One row per election. Times are stored as UTC ISO strings; the dashboard
-- edits them in Toronto time.
CREATE TABLE "Election" (
  "id"                    TEXT PRIMARY KEY NOT NULL,
  "title"                 TEXT NOT NULL,
  "intro"                 TEXT NOT NULL DEFAULT '',
  "thankYouMessage"       TEXT NOT NULL DEFAULT '',
  "opensAt"               TEXT NOT NULL,
  "closesAt"              TEXT NOT NULL,
  "status"                TEXT NOT NULL DEFAULT 'draft', -- draft | active | archived
  "candidatesPublishedAt" TEXT,
  "candidatesPublishedBy" TEXT,
  "createdBy"             TEXT NOT NULL,
  "createdAt"             TEXT NOT NULL,
  "updatedAt"             TEXT NOT NULL
);

-- Positions members can stand for (e.g. "Director", 5 seats)
CREATE TABLE "ElectionPost" (
  "id"           TEXT PRIMARY KEY NOT NULL,
  "electionId"   TEXT NOT NULL REFERENCES "Election"("id") ON DELETE CASCADE,
  "title"        TEXT NOT NULL,
  "description"  TEXT NOT NULL DEFAULT '',
  "seats"        INTEGER NOT NULL DEFAULT 1,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt"    TEXT NOT NULL,
  "updatedAt"    TEXT NOT NULL
);
CREATE INDEX "ElectionPost_election_idx" ON "ElectionPost"("electionId", "displayOrder");

-- Members who can review nominations (they see phone numbers and notes)
CREATE TABLE "ElectionCommissioner" (
  "userId"  TEXT PRIMARY KEY NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "addedBy" TEXT NOT NULL,
  "addedAt" TEXT NOT NULL
);

-- One nomination per member per election. Name and email are copied from the
-- account at submission, so the record stands even if the account changes.
CREATE TABLE "Nomination" (
  "id"                     TEXT PRIMARY KEY NOT NULL,
  "electionId"             TEXT NOT NULL REFERENCES "Election"("id"),
  "postId"                 TEXT NOT NULL REFERENCES "ElectionPost"("id"),
  "userId"                 TEXT NOT NULL,
  "fullName"               TEXT NOT NULL,
  "email"                  TEXT NOT NULL,
  "ballotName"             TEXT NOT NULL,
  "phone"                  TEXT NOT NULL,
  "city"                   TEXT NOT NULL,
  "about"                  TEXT NOT NULL,
  "goals"                  TEXT NOT NULL,
  "photoKey"               TEXT NOT NULL,
  "photoContentType"       TEXT NOT NULL,
  "declarationsVersion"    TEXT NOT NULL,
  "status"                 TEXT NOT NULL DEFAULT 'submitted', -- submitted | eligible | not_eligible | withdrawn
  "commissionerNote"       TEXT,
  "statusUpdatedBy"        TEXT,
  "statusUpdatedAt"        TEXT,
  "submittedAt"            TEXT NOT NULL, -- UTC ISO
  "submittedAtToronto"     TEXT NOT NULL, -- e.g. "2026-12-03 21:14:05 EST"
  "createdAt"              TEXT NOT NULL,
  "updatedAt"              TEXT NOT NULL
);
CREATE UNIQUE INDEX "Nomination_election_user_unique" ON "Nomination"("electionId", "userId");
CREATE INDEX "Nomination_election_status_idx" ON "Nomination"("electionId", "status");

-- Append-only record of everything that happens in an election: submissions,
-- status changes, exports, publishing, date changes, voter approvals.
CREATE TABLE "ElectionLog" (
  "id"           TEXT PRIMARY KEY NOT NULL,
  "electionId"   TEXT,
  "nominationId" TEXT,
  "action"       TEXT NOT NULL,
  "actorEmail"   TEXT NOT NULL,
  "actorRole"    TEXT NOT NULL, -- candidate | commissioner | admin
  "details"      TEXT NOT NULL DEFAULT '{}', -- JSON
  "ip"           TEXT,
  "userAgent"    TEXT,
  "createdAt"    TEXT NOT NULL
);
CREATE INDEX "ElectionLog_election_idx" ON "ElectionLog"("electionId", "createdAt");
CREATE INDEX "ElectionLog_nomination_idx" ON "ElectionLog"("nominationId", "createdAt");

CREATE TRIGGER "ElectionLog_no_update" BEFORE UPDATE ON "ElectionLog"
BEGIN SELECT RAISE(ABORT, 'ElectionLog is append-only'); END;
CREATE TRIGGER "ElectionLog_no_delete" BEFORE DELETE ON "ElectionLog"
BEGIN SELECT RAISE(ABORT, 'ElectionLog is append-only'); END;

-- Commissioners' address: nomination copies go here, and candidate copies come from it.
INSERT OR IGNORE INTO "EmailSender" ("purpose", "address", "updatedBy", "updatedAt")
VALUES ('elections', 'elections@ambedkaritebuddhist.org', 'migration 0034', '2026-12-01T00:00:00.000Z');

-- Starter announcement for Dashboard → Email Members
INSERT OR IGNORE INTO "EmailTemplate" ("id", "name", "subject", "body", "updatedBy", "createdAt", "updatedAt") VALUES
  ('tpl-nominations-open', 'Nominations are open', '{{org_name}} Board Election: nominations are open', 'Jai Bhim {{first_name}},

Nominations are now open for the {{org_name}} Board of Directors. There are 5 director seats, each for a 2-year term.

Nominations close at 11:59 pm on Sunday, December 6.

To nominate yourself, sign in and fill in the form:
https://www.ambedkaritebuddhist.org/elections

Only members on the final voters'' list can nominate. Know someone who would do a great job? Encourage them to nominate themselves.

In the Dhamma,
The Election Commissioners
{{org_name}}', NULL, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
