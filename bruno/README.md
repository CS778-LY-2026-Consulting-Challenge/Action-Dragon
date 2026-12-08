# Action Dragon MVP requests

Both collections use the Local environment and the `/api` prefix. See the [contract and owners](../docs/api-contract.md).

- **verified** contains requests for registered routes. Run the requests in sequence against the isolated fixture server. Signed-out private requests expect 401. Empty signup/Google bodies check DTO validation (400); they do not exercise an identity provider or deliver mail.
- For the positive login, session and trade-detail requests, the preparation program supplies BRUNO_LOGIN_EMAIL and BRUNO_LOGIN_PASSWORD to the CLI process. It generates the fixture password for this run; do not store personal credentials in the collection. Login sets the HttpOnly cookie, session verifies the database UUID, and the participant detail request reads tradeId. The authenticated POST /items request checks DTO rejection with an empty body. Successful create and increment run against dedicated database fixtures in the HTTP suite. Logout precedes the final signed-out inventory check.
- To try the three trade decisions manually, set `acceptTradeId`, `declineTradeId` and `cancelTradeId` to three separate pending test requests in the Local environment. Sign in as the card owner for Accept and Decline, and as the requester for Cancel. Each request checks the returned trade ID and status. The isolated fixture runner creates these requests and passes their IDs to Bruno automatically.
- The venue requests list public venues and save `venueId` on the newly accepted `acceptTradeId` before signing out.
- **planned** contains templates for future contracts and is excluded from the verified run.
- The personal HTTP suite starts its own local test server with an ephemeral signing key and exercises successful Dashboard, history and message-send flows against a dedicated PostgreSQL database. No test login endpoint is registered. See the [integration report](../docs/integration-report.md) for the commands.
