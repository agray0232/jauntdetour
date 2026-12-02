# Session Management

**Applies to:** Microsoft Entra External ID + Express backend
**Last Updated:** August 22, 2026

How JauntDetour keeps a user signed in after the [hosted login flow](implementation-guide.md), and how sessions end. Authorization is **cookie-only and server-side**: the backend runs the confidential-client OAuth exchange, resolves the user, and stores session state server-side keyed by a signed, `httpOnly` cookie. The browser never sends access tokens to our API. Session state is persisted in PostgreSQL via [`connect-pg-simple`](https://github.com/voxpelli/node-connect-pg-simple), so sessions survive backend restarts and are shared across instances.

---

## How it works

Entra (via MSAL) issues and validates tokens during the login exchange. Once a user is signed in, the backend does the ongoing work:

1. After `/auth/callback`, resolve/upsert the user and store `user_id` in a server-side session backed by PostgreSQL. The browser receives only the signed, `httpOnly` session cookie.
2. On each API call, `requireAuth` loads the session from the store, sets `req.userId`, and every query is scoped by that server-trusted `user_id` (see [implementation guide](implementation-guide.md#4-protecting-api-routes)). The client-supplied identity is never trusted.
3. On logout, destroy the server-side session, clear the cookie, and redirect through Entra's logout endpoint.

```
Browser ──login──▶ Entra hosted UI ──code──▶ Backend
Backend ──verify, upsert user, create server-side session, set httpOnly cookie──▶ Browser
Browser ──API + session cookie──▶ Backend (load session, scope by user_id)
```

The session store is PostgreSQL — no Redis is required for the current build.

---

## Token lifetimes

| Token         | Lifetime                                   | Storage                            |
| ------------- | ------------------------------------------ | ---------------------------------- |
| Access token  | 15–60 min                                  | Backend, during the login exchange |
| Refresh token | 7–30 days (rotated by Entra)               | MSAL cache (backend)               |
| App session   | Match refresh window; absolute cap 90 days | PostgreSQL `session` table         |

The signed, `httpOnly` cookie only carries the session id; the session record itself lives in the PostgreSQL `session` table (managed by `connect-pg-simple`). Expired rows are pruned by the store's expiry sweep on the `expire` index.

---

## Logout & revocation

- **User logout** — destroy the server-side session and clear the cookie, then call Entra's `logout` endpoint to end the IdP session.
- **Password change / account deletion** — handled in the Entra user flow; our app simply stops accepting the old session on next verification.
- **Force sign-out for one session** — deleting its row from the `session` table (or calling `req.session.destroy`) revokes it immediately, because authorization reads server-side session state on every request.

```javascript
router.post("/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    const logoutUrl =
      `${authority}oauth2/v2.0/logout` +
      `?post_logout_redirect_uri=${encodeURIComponent(process.env.FRONTEND_URL)}`;
    res.redirect(logoutUrl);
  });
});
```

---

## Timeouts

- **Idle timeout:** 30 minutes of inactivity.
- **Absolute timeout:** 12 hours for sensitive sessions, 90 days hard cap before forced re-authentication.

Because authorization reads server-side session state on every request, destroying or expiring a session takes effect on the next call.

---

## Session store: PostgreSQL (connect-pg-simple)

**Current build:** sessions are persisted server-side in PostgreSQL through
[`connect-pg-simple`](https://github.com/voxpelli/node-connect-pg-simple), reusing
the existing `pg` pool. Session records survive backend restarts and are shared
across instances, so the app can scale horizontally without sticky sessions.

The store reads and writes the `session` table (`sid`, `sess`, `expire`). The
table is created by the database schema, **not** at runtime — the store runs with
`createTableIfMissing: false`, and the runtime `jauntdetour_app` role holds DML
only (no `CREATE`). See the session store DDL in
[schema.sql](../database/schema.sql) and the standalone migration
[`docs/database/migrations/20260822_add_session_store.sql`](../database/migrations/20260822_add_session_store.sql),
plus the rollout sequence in the
[implementation guide](../database/implementation-guide.md#2a-session-store-ddl-existing-databases).

What this gives us:

- Sessions persist across backend restarts and deploys.
- Any instance can serve any request — no session affinity required.
- Immediate, per-session revocation by deleting the session row.

### Future: global revocation and concurrency limits

If a later feature needs an admin "sign out all devices" control or per-user
concurrent-session caps, add a small index of a user's session ids (keyed by
`user_id`) so all of a user's sessions can be revoked at once. Redis is an
alternative backing store when very high session churn makes that lookup hot;
it is not required for the current build.

---

## Resources

- [MSAL token lifecycle](https://learn.microsoft.com/entra/identity-platform/msal-acquire-cache-tokens)
- [Entra External ID sign-out](https://learn.microsoft.com/entra/external-id/customers/how-to-user-flow-sign-up-sign-in-customers)
