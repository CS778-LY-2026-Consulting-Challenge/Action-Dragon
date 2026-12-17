ALTER TABLE trade_requests
  ADD COLUMN owner_no_show boolean NOT NULL DEFAULT false,
  ADD COLUMN requester_no_show boolean NOT NULL DEFAULT false;
