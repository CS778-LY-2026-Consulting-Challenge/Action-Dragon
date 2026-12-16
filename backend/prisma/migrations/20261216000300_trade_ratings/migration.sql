BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_RECEIVED';
CREATE TABLE trade_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id uuid NOT NULL REFERENCES trade_requests(id) ON UPDATE RESTRICT ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES users(id) ON UPDATE RESTRICT ON DELETE CASCADE,
  reviewee_id uuid NOT NULL REFERENCES users(id) ON UPDATE RESTRICT ON DELETE CASCADE,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment varchar(500),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (reviewer_id <> reviewee_id)
);
CREATE UNIQUE INDEX trade_ratings_trade_id_reviewer_id_key ON trade_ratings(trade_id,reviewer_id);
CREATE INDEX trade_ratings_reviewee_id_created_at_id_idx ON trade_ratings(reviewee_id,created_at,id);
COMMIT;
