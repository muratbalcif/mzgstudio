# Purchase API Contract — MZG Studio ↔ Reflex Rush

MZG Studio API owns store verification and the purchase ledger.  
Reflex Rush backend owns wallet balances and entitlements.

## Player → MZG Studio

Base: `https://<MZG_API_HOST>/api/v1/purchases`  
Auth: `Authorization: Bearer <Firebase ID token>`  
Never send Cloudflare Access tokens from the game client.

### `POST /verify`

```json
{
  "applicationId": "app_onesecond",
  "platform": "android",
  "productId": "onesecond_coins_500",
  "purchaseToken": "<Google Play purchase token>"
}
```

- `applicationId` may be `app_onesecond` or slug `onesecond`.
- Do **not** send `playerId` or coin amounts. Player is taken from the Firebase token `sub`. Reward amounts come from the server product registry.

Responses:

| Status | Body |
|--------|------|
| 200 | `{ "status": "VERIFIED" \| "ALREADY_PROCESSED", "transactionId", "grantStatus", "productId" }` |
| 202 | `{ "status": "PENDING", "transactionId", "grantStatus", "productId" }` |
| 400 | `{ "error": "<CODE>", "message", "transactionId?" }` |
| 401 / 429 | auth / rate limit |

Important codes: `INVALID_PRODUCT`, `PURCHASE_OWNER_MISMATCH`, `PURCHASE_REVOKED`, `APPLE_PROVIDER_UNAVAILABLE`, `GOOGLE_CREDENTIALS_MISSING`, `PURCHASE_NOT_FOUND`.

### `GET /transactions/:id`

Returns the caller's transaction (ownership enforced). No purchase tokens in the payload.

### `GET /entitlements?applicationId=app_onesecond`

Verified + granted, non-refunded purchases for the authenticated player.

### `POST /restore`

```json
{ "applicationId": "app_onesecond" }
```

Same entitlement projection as `GET /entitlements` (ledger restore; store re-verify is out of band via RTDN / reconciliation).

### `POST /webhooks/google`

Google RTDN / Pub/Sub push. Auth: `Authorization: Bearer <GOOGLE_RTDN_PUSH_SECRET>`. Not called by the game client.

---

## MZG Studio → Reflex Rush (server-to-server grant)

Base: `{purchase_applications.grant_base_url}`  
Path: `POST /internal/v1/purchases/grant`

### Headers

- `Content-Type: application/json`
- `Idempotency-Key: grant:<mzg_transaction_id>`
- `X-MZG-Grant-Signature: <hex(HMAC-SHA256(raw_body, PURCHASE_GRANT_SECRET))>`

### Body

```json
{
  "transactionId": "<mzg uuid>",
  "applicationId": "app_onesecond",
  "playerId": "<firebase uid / Reflex Rush player id>",
  "productId": "onesecond_coins_500",
  "productType": "CONSUMABLE",
  "entitlementIds": [],
  "coinAmount": 500,
  "quantity": 1,
  "platform": "android",
  "externalTransactionId": "GPA....",
  "idempotencyKey": "grant:<mzg uuid>"
}
```

### Reflex Rush responsibilities

1. Verify HMAC with the shared `PURCHASE_GRANT_SECRET`.
2. Map `playerId` to the local player; reject unknown players.
3. Apply entitlements / SC **idempotently** on `idempotencyKey` / `transactionId`.
4. Never trust client-reported coin amounts; use `coinAmount` / `entitlementIds` from this body (already registry-sourced by MZG).
5. Return `2xx` only after the local grant is durable.
6. On duplicate idempotency key with the same payload, return `2xx` (no double credit).

### Ordering guarantees (distributed)

MZG does **not** assume a distributed transaction.

1. MZG verifies with Google → writes `purchase_transactions` (`VERIFIED`, `grant_status=PENDING`) → outbox `GRANT`.
2. Dispatcher calls Reflex Rush grant endpoint.
3. On grant success → `grant_status=GRANTED` → outbox `ACKNOWLEDGE` (non-consumable) or `CONSUME` (consumable).
4. Google ack/consume runs **only after** grant success.
5. Failures retry via outbox with exponential backoff; admin can `POST /api/v1/admin/purchases/grants/retry`.
6. Refunds / RTDN mark `verification_status=REFUNDED`; Reflex Rush should revoke on a follow-up signal in a later stage (ledger already records refund).

---

## Product registry (Reflex Rush)

| product_id | type | reward |
|------------|------|--------|
| `onesecond_remove_ads` | NON_CONSUMABLE | `entitlement_remove_ads` |
| `onesecond_premium_themes` | NON_CONSUMABLE | `entitlement_premium_themes` |
| `onesecond_premium_cosmetics` | NON_CONSUMABLE | `entitlement_premium_cosmetics` |
| `onesecond_supporter_pack` | NON_CONSUMABLE | remove_ads + supporter frame/title |
| `onesecond_coins_500` | CONSUMABLE | 500 SC |
| `onesecond_coins_1500` | CONSUMABLE | 1500 SC |
| `onesecond_coins_4000` | CONSUMABLE | 4000 SC |
| `onesecond_coins_10000` | CONSUMABLE | 10000 SC |

Package name registered for Android: `com.mzglabs.onesecond`.

---

## Client integration sketch (Godot / Nest)

1. Complete Play Billing purchase → obtain `purchaseToken`.
2. Call MZG `POST /purchases/verify` with Firebase ID token.
3. Poll `GET /purchases/transactions/:id` until `grantStatus=GRANTED` (or rely on Reflex Rush wallet refresh).
4. Optionally refresh local entitlements from Reflex Rush (source of truth for owned items / SC).
5. Do not call Google acknowledge/consume from the client for server-managed products; MZG owns that after grant.
