# API

Base URL `https://api.mzgstudio.com/api/v1`. JSON error responses use an `error` code, with field issues on schema validation failures. Admin requests require a Cloudflare Access assertion. Cross-origin browser mutations require both the configured origin and `X-MZG-Request: 1`.

| Scope | Paths and operations |
| --- | --- |
| Health | GET `/health` |
| Public catalog | GET `/public/products`, `/public/products/:slug`, `/public/settings`, `/public/legal/:product/:type`, `/public/snapshot`, `/public/app-ads.txt` |
| Public submission | POST `/public/contact`, `/public/events` |
| Identity and overview | GET `/admin/me`, `/admin/dashboard`, `/admin/audit` |
| Products | GET/POST `/admin/products`, GET/PUT/DELETE `/admin/products/:id`, POST `/:id/duplicate`, POST `/bulk/update` under products |
| Media | GET/POST `/admin/media`, PUT/DELETE `/admin/media/:id`, GET `/admin/media/:id/file` |
| Stores | GET `/admin/stores`, POST `/admin/stores/sync`, POST `/admin/stores/:job/apply` |
| Legal | GET/POST `/admin/legal`, GET `/admin/legal/:id`, POST `/admin/legal/:id/publish/:version` |
| Ads | GET `/admin/ads`; POST, PUT and DELETE on network and seller subresources |
| Messages | GET `/admin/messages`, PUT/DELETE `/admin/messages/:id` |
| Analytics | GET `/admin/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD`, optional `format=csv` |
| Settings and users | GET/PUT `/admin/settings`, GET/POST `/admin/users`, PUT `/admin/users/:id` |
| Publications | GET/POST `/admin/publications`, POST `/admin/publications/reconcile`, POST `/admin/publications/:id/retry` |
| Build | GET `/build/snapshot`, GET `/build/media/:id` with separate bearer token |

Product list filters include `q`, `category`, `status`, `sort`, `page`, and `limit`. Published reads have a snapshot ETag. An unpublished snapshot or draft record never appears in a public read response.
