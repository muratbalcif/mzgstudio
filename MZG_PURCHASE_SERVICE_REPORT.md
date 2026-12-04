# MZG Studio — Central Purchase Verification Service

Additive multi-app purchase verification for `apps/api` (Cloudflare Workers + Hono + D1). CMS, publication, Cloudflare Access admin auth, and existing security controls are unchanged.

## What shipped

| Area | Location |
|------|----------|
| Migration (additive) | `packages/database/migrations/0002_purchases.sql` |
| Module | `apps/api/src/purchases/` |
| Player API | `/api/v1/purchases/*` (Firebase ID token) |
| Admin API | `/api/v1/admin/purchases/*` (Cloudflare Access) |
| Admin UI | Purchases nav + `purchases-panel.tsx` |
| Tests | `apps/api/tests/purchases.test.mjs` |
| Client contract | `PURCHASE_API_CONTRACT.md` |

### Components

- `PurchaseVerificationService` — fail-closed verify, replay, pending, ownership bind
- `GooglePlayVerificationProvider` — Android Publisher API + SA OAuth2 (Workers-safe)
- `AppleVerificationProvider` — refuses all verifications (stage 1)
- `ProductRegistry` — server-side product / SC amounts
- `PurchaseRepository` — ledger + outbox + events
- `PurchaseGrantDispatcher` — durable outbox → Reflex Rush S2S grant → ack/consume
- `PurchaseReconciliationService` — cron outbox drain, pending promote, refund scan, RTDN

## Reflex Rush seed

- Application id: `app_onesecond` (slug `onesecond`)
- Android package in registry: `com.mzglabs.onesecond` (per product requirement)
- Non-consumables: `onesecond_remove_ads`, `onesecond_premium_themes`, `onesecond_premium_cosmetics`, `onesecond_supporter_pack`
- Consumables (SC from registry only): 500 / 1500 / 4000 / 10000

**Note:** Godot `export_presets.cfg` currently uses `com.mzglabs.reflexrush`. Align Play Console package, registry `android_package_name`, and the shipped APK before production verify. Do not change product IDs.

## Security model

- Player routes: Firebase JWT (`FIREBASE_PROJECT_ID`). Never Cloudflare Access for mobile players.
- Admin routes: existing Access JWT + CSRF/origin for `/admin/*`.
- Production `API_HOST` / origin checks unchanged.
- Purchase token hashed (`RATE_LIMIT_SALT`) + AES-GCM encrypted (`PURCHASE_TOKEN_SECRET`); plaintext never logged.
- Unique `(application_id, purchase_token_hash)` prevents replay.
- Client `playerId` ignored; identity from Firebase `sub`.
- Coin amounts only from `purchase_products.coin_amount`.
- Grant before Google consume; ack after non-consumable grant.
- No admin endpoint to manually award SC.
- RTDN webhook: bearer `GOOGLE_RTDN_PUSH_SECRET` + event dedupe.

## Pre-production checklist (do not deploy until ready)

### 1. D1 migration

```bash
# local
cd apps/api
npx wrangler d1 migrations apply mzgstudio --local --config wrangler.local.jsonc

# remote (staging/production binding name from your wrangler config)
npx wrangler d1 migrations apply <D1_DATABASE_NAME> --remote --config <wrangler-config>
```

Migration `0002_purchases.sql` is additive only; it does not delete or alter CMS tables.

### 2. Cloudflare Worker secrets

```bash
npx wrangler secret put FIREBASE_PROJECT_ID
npx wrangler secret put PURCHASE_TOKEN_SECRET          # ≥32 bytes recommended
npx wrangler secret put PURCHASE_GRANT_SECRET          # HMAC shared with Reflex Rush
npx wrangler secret put GOOGLE_PLAY_SERVICE_ACCOUNT_JSON  # full SA JSON string
npx wrangler secret put GOOGLE_RTDN_PUSH_SECRET
```

Also ensure existing `RATE_LIMIT_SALT` remains set (used for token hashing + rate limits).

Never commit the service-account JSON or secrets into the repo.

### 3. Google Play Console

1. Create a Google Cloud service account with **Android Publisher** scope.
2. Link the SA email in Play Console → Users and permissions (View financial data + manage orders / reply as needed for acknowledge & consume).
3. Confirm in-app products exist with the exact product IDs above.
4. Confirm the licensed package name matches `purchase_applications.android_package_name`.
5. Configure Real-time developer notifications → Pub/Sub → HTTPS push to  
   `https://<API_HOST>/api/v1/purchases/webhooks/google`  
   with Authorization bearer = `GOOGLE_RTDN_PUSH_SECRET`.

### 4. Reflex Rush backend

1. Implement `POST /internal/v1/purchases/grant` per `PURCHASE_API_CONTRACT.md`.
2. Set `purchase_applications.grant_base_url` for `app_onesecond` to the Reflex Rush API origin.
3. Share `PURCHASE_GRANT_SECRET` with the Reflex Rush env for HMAC verification.
4. Keep wallet / entitlements authoritative on Reflex Rush; MZG remains verify + ledger only.

### 5. Cron

Existing Worker `scheduled` handler now also runs `PurchaseReconciliationService.tick()` (outbox retry, pending promote, refund scan). No separate cron secret required beyond Play credentials for refund scans.

## Explicit non-goals (stage 1)

- Apple App Store Server API verification (fail-closed stub only)
- Subscriptions
- Manual SC grants from admin
- Production mock verification
- Changing existing product IDs or deleting D1 CMS data
