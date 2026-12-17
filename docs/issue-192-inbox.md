# Issue 192 · Chat and notifications

Implementation for review against sprint2 at 873a338. The migration assumes a two-person trade.
Existing messages receive a cutover timestamp to avoid a false backlog. It is not evidence of prior viewing.
New messages have no read timestamp. No historical events are replayed.

## Contract

All paths use /api, the current auth cookie, and the existing data envelope. For all three new PATCH
routes send X-Expected-User-Id equal to the current viewer. Missing or malformed headers yield 400.
A mismatch yields 409. The header never grants access. A resource owned by someone else yields 404.

| Method and path                            | Behavior                                                                                                                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /dashboard/summary                     | Preserves openRequests and adds incomingPendingRequests, outgoingPendingRequests, unreadMessages, unreadTradeEvents.                                                                        |
| GET /dashboard/activity?tradeIds=UUID,UUID | Same totals, viewerId and conversations with tradeRequestId, unreadCount and firstUnreadMessageId. Up to 50 unique IDs. Foreign IDs omitted.                                                |
| GET /trades/requests/:id/messages          | Opt in to includeReadState=true for a viewer-relative unread flag. unreadOnly=true returns only unread incoming messages. Existing before pagination remains valid. GET performs no writes. |
| PATCH /trades/requests/:id/messages/read   | Body contains messageIds, 1–100 distinct incoming UUIDs from this trade. All-or-nothing. Returns tradeRequestId and updatedCount. Terminal histories remain readable.                       |
| GET /notifications                         | Recipient only. Optional unreadOnly=true, limit 1–100 (default 20), opaque cursor. Returns items, nextCursor, viewerId, unreadTotal and unreadTradeEvents.                                  |
| PATCH /notifications/:id/read              | Empty object. Returns id and first readAt.                                                                                                                                                  |
| PATCH /notifications/read-all              | Empty object. Sets readAt on the current recipient’s existing unread notifications only. Returns updatedCount.                                                                              |

Trade requests, acceptance, decline, cancellation and final settlement create one event for the other
party in the existing transaction. The final confirmer triggers the event to the first confirmer.
Venue edits, printing reviews and retries are silent. Message events do not duplicate message text.
The bell counts trade events only. The inbox lists both kinds. Reading chat marks its notification,
but clearing notifications leaves messages and pending trades alone. Inbox links open the related
trade or chat. The pending filter uses shared PENDING and trade headers, never individual card lines.

## Review and verification

Check historical cutover with the schema owner and review the two trade write hooks with the trades owner.
Use Node 22.18+ within 22.x. Run the project formatter, Prisma validation, generate, typecheck,
lint, build and tests. With an approved loopback development configuration, run the existing
backend/test/prepare-personal-db.cjs from backend with AD_VERIFY_192=1. Only the new random
test database receives migrations and fixture writes. This additionally rehearses versions 8, 12, 13, 14 and 15
with a synthetic pre-upgrade chat. It needs CREATEDB and pg_trgm. A configured PLAYWRIGHT_MODULE
adds browser checks. The test database is left in place for inspection.

Avoid applying this migration to a shared database until policy and review are complete. The original
14 migration directories must be unchanged. If other migrations land, recheck the baseline and the
schema assertions before merging. No reset, db push, deployment or forced Git operations required.
