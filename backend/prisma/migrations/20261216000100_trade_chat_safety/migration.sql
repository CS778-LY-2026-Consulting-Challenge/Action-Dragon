BEGIN;
CREATE TYPE "ReportReason" AS ENUM ('HARASSMENT', 'SUSPECTED_SCAM', 'MISREPRESENTED_CARD', 'INAPPROPRIATE_CONTENT');

CREATE TABLE player_blocks (
  blocker_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE TABLE trade_reports (
  trade_id uuid NOT NULL REFERENCES trade_requests(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  reporter_id uuid NOT NULL REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  reported_id uuid NOT NULL REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  reason "ReportReason" NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (trade_id, reporter_id, reason),
  CHECK (reporter_id <> reported_id)
);
COMMIT;
