PRAGMA foreign_keys = ON;

-- Central multi-app purchase verification ledger (additive; does not alter CMS tables).

CREATE TABLE purchase_applications (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  android_package_name TEXT,
  ios_bundle_id TEXT,
  grant_base_url TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE purchase_products (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES purchase_applications(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK(platform IN ('android','ios','both')),
  product_type TEXT NOT NULL CHECK(product_type IN ('NON_CONSUMABLE','CONSUMABLE','SUBSCRIPTION')),
  entitlement_ids TEXT NOT NULL CHECK(json_valid(entitlement_ids)),
  coin_amount INTEGER NOT NULL DEFAULT 0 CHECK(coin_amount >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(application_id, product_id)
);
CREATE INDEX purchase_products_app ON purchase_products(application_id, active);

CREATE TABLE purchase_transactions (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES purchase_applications(id),
  platform TEXT NOT NULL CHECK(platform IN ('android','ios')),
  product_id TEXT NOT NULL,
  external_transaction_id TEXT NOT NULL,
  purchase_token_hash TEXT NOT NULL,
  purchase_token_encrypted TEXT,
  player_id TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity > 0),
  verification_status TEXT NOT NULL CHECK(verification_status IN (
    'PENDING','VERIFIED','REJECTED','REFUNDED','REVOKED','EXPIRED'
  )),
  grant_status TEXT NOT NULL CHECK(grant_status IN (
    'NOT_REQUIRED','PENDING','GRANTED','FAILED','RETRYING'
  )),
  acknowledgement_status TEXT NOT NULL CHECK(acknowledgement_status IN (
    'NOT_REQUIRED','PENDING','ACKNOWLEDGED','CONSUMED','FAILED'
  )),
  order_id TEXT,
  purchase_state INTEGER,
  verified_at TEXT,
  granted_at TEXT,
  acknowledged_at TEXT,
  refunded_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(application_id, purchase_token_hash),
  UNIQUE(application_id, platform, external_transaction_id)
);
CREATE INDEX purchase_transactions_player ON purchase_transactions(application_id, player_id, created_at DESC);
CREATE INDEX purchase_transactions_status ON purchase_transactions(verification_status, grant_status, acknowledgement_status);

CREATE TABLE purchase_grants (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES purchase_transactions(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL REFERENCES purchase_applications(id),
  player_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  grant_type TEXT NOT NULL CHECK(grant_type IN ('ENTITLEMENT','CURRENCY')),
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  status TEXT NOT NULL CHECK(status IN ('PENDING','SUCCEEDED','FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX purchase_grants_tx ON purchase_grants(transaction_id);

CREATE TABLE purchase_events (
  id TEXT PRIMARY KEY,
  application_id TEXT REFERENCES purchase_applications(id),
  transaction_id TEXT REFERENCES purchase_transactions(id),
  event_type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  created_at TEXT NOT NULL
);
CREATE INDEX purchase_events_timeline ON purchase_events(created_at DESC);

CREATE TABLE purchase_outbox (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES purchase_transactions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('GRANT','ACKNOWLEDGE','CONSUME','RECONCILE')),
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  status TEXT NOT NULL CHECK(status IN ('PENDING','PROCESSING','SUCCEEDED','FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TEXT NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX purchase_outbox_ready ON purchase_outbox(status, available_at);

-- Reflex Rush (com.mzglabs.onesecond) product registry seed.
INSERT INTO purchase_applications(id, slug, display_name, android_package_name, ios_bundle_id, grant_base_url, active, created_at, updated_at)
VALUES (
  'app_onesecond',
  'onesecond',
  'Reflex Rush',
  'com.mzglabs.onesecond',
  'com.mzglabs.onesecond',
  NULL,
  1,
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT INTO purchase_products(id, application_id, product_id, platform, product_type, entitlement_ids, coin_amount, active, created_at, updated_at) VALUES
('prod_onesecond_remove_ads','app_onesecond','onesecond_remove_ads','both','NON_CONSUMABLE','["entitlement_remove_ads"]',0,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_premium_themes','app_onesecond','onesecond_premium_themes','both','NON_CONSUMABLE','["entitlement_premium_themes"]',0,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_premium_cosmetics','app_onesecond','onesecond_premium_cosmetics','both','NON_CONSUMABLE','["entitlement_premium_cosmetics"]',0,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_supporter_pack','app_onesecond','onesecond_supporter_pack','both','NON_CONSUMABLE','["entitlement_remove_ads","frame_supporter","title_supporter"]',0,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_coins_500','app_onesecond','onesecond_coins_500','both','CONSUMABLE','[]',500,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_coins_1500','app_onesecond','onesecond_coins_1500','both','CONSUMABLE','[]',1500,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_coins_4000','app_onesecond','onesecond_coins_4000','both','CONSUMABLE','[]',4000,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('prod_onesecond_coins_10000','app_onesecond','onesecond_coins_10000','both','CONSUMABLE','[]',10000,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
