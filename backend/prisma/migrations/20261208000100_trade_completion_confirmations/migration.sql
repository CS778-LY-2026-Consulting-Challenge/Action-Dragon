ALTER TABLE trade_requests
  ADD COLUMN requester_completed_at TIMESTAMPTZ(3),
  ADD COLUMN owner_completed_at TIMESTAMPTZ(3);

UPDATE trade_requests
SET requester_completed_at = completed_at, owner_completed_at = completed_at
WHERE status = 'COMPLETED';
