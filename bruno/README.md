# Action Dragon MVP requests

Both collections use the Local environment and the `/api` prefix. See the [contract and owners](../docs/api-contract.md).

- **verified** has 13 requests for registered routes. Run the collection in sequence so the session request sees the login cookie. It checks health, demo login/session/logout, the 13-field card search, and the private routes' rejection of a demo identity. The fixture search expects Fixture Ember Drake in AD1. From this directory's `verified` subfolder use `bru run --env Local`.
- **planned** has 19 templates owned by the corresponding business teams. Their names carry the planned/unimplemented label. Status assertions describe prospective success on a fixture system. The templates include writes and have not passed a server acceptance run.
- The personal HTTP suite starts its own local test server with an ephemeral signing key and exercises successful Dashboard, history and message-send flows against a dedicated PostgreSQL database. No test login endpoint is registered. See the [verification report](../docs/personal-api-verification.md) for the commands.
