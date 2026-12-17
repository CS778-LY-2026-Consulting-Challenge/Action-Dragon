-- #192. Existing messages start with no backlog. This timestamp is a cutover
-- marker, not evidence that the recipient actually saw historical messages.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE messages ADD COLUMN read_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE messages ALTER COLUMN read_at DROP DEFAULT;
CREATE INDEX messages_unread_idx ON messages(trade_request_id, sender_id) WHERE read_at IS NULL;

CREATE TYPE "NotificationType" AS ENUM
  ('MESSAGE_RECEIVED','TRADE_REQUESTED','TRADE_ACCEPTED','TRADE_DECLINED','TRADE_CANCELLED','TRADE_COMPLETED');
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  trade_request_id uuid NOT NULL REFERENCES trade_requests(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  message_id uuid REFERENCES messages(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  type "NotificationType" NOT NULL,
  event_key text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at timestamptz(3),
  CONSTRAINT notifications_parties CHECK (recipient_id <> actor_id),
  CONSTRAINT notifications_payload CHECK ((type = 'MESSAGE_RECEIVED') = (message_id IS NOT NULL))
);
CREATE UNIQUE INDEX notifications_recipient_id_event_key_key ON notifications(recipient_id,event_key);
CREATE INDEX notifications_recipient_id_created_at_id_idx ON notifications(recipient_id, created_at, id);
CREATE INDEX notifications_recipient_id_read_at_type_idx ON notifications(recipient_id, read_at, type);
CREATE INDEX notifications_message_id_idx ON notifications(message_id);
CREATE INDEX notifications_trade_request_id_idx ON notifications(trade_request_id);
COMMIT;
