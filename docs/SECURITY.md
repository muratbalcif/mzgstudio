# Security

The Worker verifies RS256 Cloudflare Access JWTs against the configured issuer's JWKS, audience and expiry. An active matching D1 identity is required. OWNER manages identities; OWNER and ADMIN manage publication and sensitive resources; EDITOR edits drafts; VIEWER is read-only. Administrative writes use exact-origin CORS and a preflight-only custom header. Each administrative mutation records its actor, resource, operation and target, without recording contact contents.

Production refuses requests to a hostname other than the configured API host. Protect the admin Pages project, its default hostname and previews with Cloudflare Access as well. There is no local production auth bypass. Hosted Access policy and CORS still require a smoke test after configuration.

Contact requires Turnstile and rate limits. Short-lived hashed rate buckets use a secret and are purged by the Worker cron. Analytics stores aggregate counters and short-lived random event IDs without storing raw IP addresses. Browser pages send analytics after consent. Rate limits and per-event deduplication reduce abuse; they do not prove visitor identity.

Upload accepts PNG, JPEG and WebP only, verifies format and dimensions, assigns random R2 object keys, and keeps originals behind auth. Build-time media is re-encoded with Sharp. Only media present in a publication can appear in the static export. Legal text is rendered as text, so markup does not execute. Secrets belong in Worker and production build configuration.
