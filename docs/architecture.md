# MK Fashion — Step 1 Architecture & Security Design

**Status:** For review and approval. This is a design document; it does not implement application code. The only schema artifact in this step is [`../prisma/schema.prisma`](../prisma/schema.prisma).

## A. Folder structure

```text
.
├── docs/
│   └── architecture.md
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed-data/
│       └── algeria/
│           ├── README.md
│           └── wilayas-communes.json
├── public/
│   ├── fonts/
│   └── brand/
├── src/
│   ├── app/
│   │   ├── [locale]/
│   │   │   ├── (storefront)/
│   │   │   ├── admin/
│   │   │   └── layout.tsx
│   │   ├── api/
│   │   │   ├── checkout/
│   │   │   ├── tracking/
│   │   │   ├── webhooks/
│   │   │   └── uploads/
│   │   └── globals.css
│   ├── components/
│   │   ├── admin/
│   │   ├── storefront/
│   │   └── ui/
│   ├── lib/
│   │   ├── auth/
│   │   ├── db/
│   │   ├── env/
│   │   ├── http/
│   │   ├── i18n/
│   │   ├── security/
│   │   └── validation/
│   ├── modules/
│   │   ├── catalog/
│   │   │   ├── service.ts
│   │   │   ├── repository.ts
│   │   │   └── schemas.ts
│   │   ├── inventory/
│   │   ├── orders/
│   │   ├── customers/
│   │   ├── shipping/
│   │   ├── finance/
│   │   ├── marketing/
│   │   ├── identity/
│   │   └── audit/
│   ├── messages/
│   │   ├── ar.json
│   │   └── fr.json
│   └── middleware.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── .env.example
├── next.config.ts
├── package.json
└── tsconfig.json
```

Each module owns its application rules in its service layer; repositories isolate persistence and always receive a verified actor/scope where access is restricted. App Router pages, server actions, and route handlers are adapters, not authorization boundaries. The storefront defaults to Arabic/RTL and offers French; the admin supports Arabic and French. The two initial branches are seed/configuration data (Cheraga and Bab Hassen), not hardcoded enum values or special-case logic.

## B. Data model and operational notes

The complete Prisma model is in [`../prisma/schema.prisma`](../prisma/schema.prisma). Monetary values are integer DZD. The schema represents dynamic branch pickup as `DeliveryType.PICKUP` plus `pickupBranchId`: PostgreSQL/Prisma enum members cannot be generated for each branch. `fulfillmentBranchId` is independent and identifies the branch selected when confirming an online order.

### Database invariants and indexes

Prisma Schema Language does not declare PostgreSQL CHECK constraints. Add these checks in a checked-in Prisma SQL migration immediately after initial table creation, and keep the migrations authoritative:

```sql
ALTER TABLE "StockLevel"
  ADD CONSTRAINT "StockLevel_quantity_nonnegative" CHECK ("quantity" >= 0);

ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "StockTransferItem"
  ADD CONSTRAINT "StockTransferItem_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "PurchaseOrderItem"
  ADD CONSTRAINT "PurchaseOrderItem_quantities_valid"
  CHECK ("quantityOrdered" > 0 AND "quantityReceived" >= 0
         AND "quantityReceived" <= "quantityOrdered");

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantities_and_money_valid"
  CHECK ("quantity" > 0 AND "unitPriceDzd" >= 0 AND "unitCostDzd" >= 0
         AND "lineTotalDzd" >= 0);
```

Also constrain nonnegative order subtotals/discount/shipping/totals, coupon quantities and DZD amounts, and other monetary/count columns in migrations. Apply CHECKs through migrations, not application-only validation. Add query-plan-driven indexes when usage is measured; the schema already indexes primary list/filter paths (status/date, branch/status/date, customer/phone, relation IDs, and lookups). Avoid indexing every low-selectivity column without evidence.

For append-only `StockMovement` and `AuditLog`, deny UPDATE/DELETE to the database application role using PostgreSQL privileges or triggers, in addition to exposing no mutation service. Corrections are compensating entries. Keep business records soft-deletable (`deletedAt`); do not cascade-delete orders, customers, stock history, audit history, or financial records. Product-image rows may be removed when the underlying product/image lifecycle is explicitly handled.

### Algeria administrative-area dataset

Do not encode a wilaya count or fixed code range in application logic. `Wilaya` and `Commune` are seeded from a maintained JSON import and linked by source codes; names and records are data, not enums.

1. Obtain the complete, current official wilaya/commune list from an authoritative Algerian government publication or service. The actual source, publication date, license/terms, and checksum must be recorded in `prisma/seed-data/algeria/README.md` alongside the imported JSON. Do not treat an unofficial repository as authoritative without verification.
2. Keep the complete source-derived dataset in `prisma/seed-data/algeria/wilayas-communes.json` with source codes and Arabic/French names. Preserve source identifiers as strings (leading zeroes may be significant); never derive the number of records from a constant.
3. Validate unique codes, names, and each commune's parent wilaya before import. Upsert by the stable source code in a transaction; do not delete unknown rows automatically. Report changed, missing, and newly added codes for a human-reviewed update.
4. Run the seed only from a trusted deployment/administrative workflow, not at public request time. Include source revision/checksum and import timestamp in its output/audit trail.
5. On dataset updates, check branches, orders, rates, and historical snapshots before deactivating or remapping a code. Preserve historical order address/name snapshots even when reference data changes.

The full official dataset is intentionally not fabricated or embedded here: its authoritative source and current completeness must be verified before loading.

### Schema caveats for implementation

- `Order.publicCode` must be generated from cryptographically secure randomness and checked for collision; it is unrelated to the internal UUID.
- `Order.idempotencyKey` should be an opaque server-issued/client-submitted token with documented lifetime and payload binding. Global uniqueness in the initial schema is conservative; if retention requires reuse, implement a dedicated idempotency record with expiry instead of deleting historical orders.
- `Shipment.status`, settlement `status`, provider metadata, and free-form role/permission keys are string-valued to avoid inventing carrier protocol or deployment-specific vocabularies. Validate allowed transitions in services. Do not infer Yalidine or ZR Express API shapes.
- `RateLimitRecord` is not the online limiter of record. Upstash Redis is; the table is only for optional durable administrative/security records and must not substitute for atomic Redis limits.
- Enforce required positive/nonnegative monetary values and cross-field rules with Zod/services and DB CHECKs. A SQL constraint cannot guarantee totals equal the sum of child rows; compute and persist all totals atomically in the order service.
- Configure PostgreSQL transaction isolation/retry behavior for stock and coupon contention. Keep all inventory/order/status mutations and their audit/status/movement entries in one transaction.

## C. Security architecture

### C1. STRIDE-lite threat model

| Surface | Main threats | Required controls |
|---|---|---|
| Public checkout | Spoofed customer input, order tampering, replay/duplicates, denial of service, inventory race, coupon abuse | Server-derived prices/totals, schema allowlists, idempotency, rate limits, honeypot/optional Turnstile, conditional stock updates in transaction, generic responses |
| Order tracking | Enumeration, unauthorized disclosure, brute force, phone/code leakage | Require both public order code and phone; normalize/compare server-side; rate limit by IP and keyed phone hash; constant-shaped failure response; return minimal status/fulfillment details only |
| Admin login | Credential stuffing, user enumeration, session theft/fixation, privilege escalation | Argon2id, generic login errors, IP/account throttles and timed lockout, secure rotated sessions, MFA-ready architecture, per-request service authorization, audit |
| Webhooks | Spoofed provider, replay, duplicate delivery, payload mutation, denial of service | Verify exact raw-body signature before processing, timing-safe comparison, timestamp/replay window where provider supports it, unique `(provider, externalId)`, payload hash, idempotent handlers |
| File uploads | Malicious content, spoofed MIME, oversized files, public executable content, stolen upload signature | Short-lived signed Cloudinary parameters, server-side MIME/size allowlist, image decoding/transformation, no SVG, constrained folder/public IDs, authorization and audit |
| CSV/PDF export | Unauthorized bulk PII access, formula injection, tenant/branch scope bypass, resource exhaustion | Permission and branch scoping in service/query, audited export intent/result, CSV neutralization, bounded/filterable exports, access-controlled generated files and short retention |

### C2. Authentication and authorization

- Only staff/admin have accounts. Public customers have no authentication account.
- Hash credentials with Argon2id using a maintained library and deployment-appropriate memory/time/parallelism parameters. Never store or log plaintext passwords. On migration, reject weak/reset credentials and use a controlled reset flow.
- Apply login throttling by IP and normalized account identifier using Upstash Redis. Use increasing temporary lockout (`lockedUntil`, `failedLoginCount`) with bounded duration; make failure responses indistinguishable for unknown, disabled, locked, and incorrect-password accounts. Do not permanently lock accounts based solely on unauthenticated traffic.
- Use server-managed sessions compatible with Auth.js v5 credentials. Cookies must be `httpOnly`, `secure` in production, `sameSite=lax`, scoped narrowly, and rotated after login/privilege change. Revoke sessions on password reset, staff disable, role/permission change, and logout. Enforce an idle and absolute expiry. Do not place sensitive authorization state in a client-readable token.
- Check permissions in every service call (and again in any query/update that accesses branch-scoped records), regardless of whether called by a server action, route handler, server component, job, or webhook. `middleware.ts` may redirect/short-circuit for UX, but is not an authorization layer. Next.js middleware is not guaranteed to cover every execution path: route handlers/server actions and direct service invocations can bypass a middleware-only policy; matcher mistakes, framework changes, and internal calls create middleware-bypass classes of bugs. The service/data layer is the security boundary.
- Require explicit action schemas (Zod `.pick()`/strict allowlists) rather than accepting Prisma-shaped objects. Never spread untrusted request fields into persistence writes.

#### Permission matrix (baseline, branch-scoped)

`*` means granted only within the assigned/authorized branch scope unless the role is global. `—` means denied. `OWNER` is global and can grant roles; ADMIN remains subject to separation-of-duties rules and cannot manage owner credentials or remove the last owner.

| Capability | OWNER | ADMIN | MANAGER | SALES | WAREHOUSE | ACCOUNTANT | VIEWER |
|---|---:|---:|---:|---:|---:|---:|---:|
| Manage staff, roles, security settings | All | Scoped; no owner grant | — | — | — | — | — |
| Catalog/category/images | All | All | * edit | read | read | read | read |
| Orders/customer contact data | All | All | * manage | * manage | * operational fields | read, masked by default | read, masked |
| Confirm/cancel orders and stock effects | All | All | * | * confirm, no manual stock override | * operational only | — | — |
| Inventory count/adjustment/transfer | All | All | * approve/manage | read | * execute; adjustments require approval | read | read |
| Shipping/provider operations | All | All | * | * prepare/track | * prepare/hand-off | read | read |
| Finance, expense approval, COD reconciliation | All | All | * view/approve bounded | — | — | * manage | read, masked |
| Marketing/ad spend/coupons | All | All | * manage | * limited campaign ops | — | read spend | read |
| Export bulk records | All | All, audited | * by permission | — by default | — by default | * finance only | — |
| Audit/security history | All | read; no mutation | * limited | — | — | * finance-relevant | — |

Store these as `Role`/`Permission` relations and seed stable permission keys; the matrix is policy documentation, not a hardcoded UI rule. Explicit per-user overrides may grant or deny only within assigned branches and cannot elevate beyond the actor's delegation ceiling. A user with `primaryBranchId = null` does not automatically gain global scope. Cross-branch access requires a distinct permission and must be audited. Mask phone/address unless a specific workflow needs them.

### C3. Order integrity and inventory

1. The server loads current variant price/cost, availability, coupon terms, shipping rate, delivery mode, and destination. Client-supplied prices, totals, discounts, branch, and stock values are ignored.
2. Validate quantity and active state. At checkout submission, check availability for a selected/eligible branch to give a prompt response, but this is advisory and does not reserve stock.
3. Bind idempotency to a canonical request hash and a bounded duplicate window. Same key + same request returns the original safe result; same key + changed request returns conflict. Also apply a duplicate-order heuristic (same normalized phone and substantially same items/address over a configurable short window); make the window a product decision and do not silently discard legitimate orders.
4. New orders do not deduct stock. At `CONFIRMED`, select and persist the fulfillment branch, then in one database transaction conditionally decrement each row (`UPDATE StockLevel SET quantity = quantity - qty WHERE variantId = ? AND branchId = ? AND quantity >= qty`). Require exactly one affected row per requested variant; otherwise roll back all changes and refuse confirmation. Record a `SALE` movement, status log, `confirmedAt`, and `stockDeductedAt` in the same transaction. The database CHECK prevents a negative quantity even if a future caller is faulty.
5. On `CANCELLED` or `RETURNED`, restore stock only when `stockDeductedAt` is set and `stockRestoredAt` is null; conditional state transition and increment plus `RETURN` movement/status log are atomic. Set `stockRestoredAt` in that transaction to make retries safe. A return must distinguish actually returned/resalable quantity in a future line-level return workflow; do not restore unreceived goods.
6. Enforce explicit valid status transitions, actor permission, and branch scope in the order service. Never allow generic update endpoints to set status or stock flags.
7. Transfers remove source stock when dispatched and add destination stock only when received. The two movements reference the transfer. Never make a transfer by editing `StockLevel` directly; audit partial receipts and cancellation policy.
8. Recalculate coupon usage and shipping/discount amounts server-side under transaction/locking or atomic conditional updates. Prevent concurrent coupon overuse. Persist immutable item price/cost/name/SKU snapshots at order creation.

### C4. Public tracking and anti-abuse

- Tracking requires both `publicCode` and phone; compare normalized input against the order's stored normalized customer phone, using a constant-time comparison where practical. Do not reveal whether either value was individually correct.
- Rate limit by client IP, keyed phone hash, and endpoint in Upstash Redis. Return the same status/body shape for not-found and mismatch cases; apply response jitter only if measured necessary and never as a substitute for throttling.
- Return only public order code, high-level status, delivery mode, and limited tracking status/reference. Do not return address, full phone, notes, prices, internal UUIDs, branch staff, or audit history.
- Checkout limits: per IP, per normalized-phone hash, and endpoint; separate keys and thresholds by action. Include a hidden honeypot field and reject submissions that fill it. Add a server-side optional Turnstile verification adapter behind a feature flag; fail closed if enabled but unverifiable.

### C5. HTTP, CSRF, CORS, and secrets

- Apply security headers: HSTS in production, `X-Content-Type-Options: nosniff`, frame denial via CSP `frame-ancestors`, strict referrer policy, and a restrictive Permissions-Policy.
- Define a nonce-based or hash-based CSP for the storefront/admin, with only required Cloudinary/analytics origins. Avoid `unsafe-eval`; avoid `unsafe-inline` where practical. Use a separate, reviewed policy for third-party scripts. CSP is defense in depth, not input sanitization.
- Every mutating route handler validates `Origin` against the exact configured first-party origin(s); reject missing/invalid origins for browser session-authenticated mutations. Use CSRF tokens where a cross-origin integration must be supported. Server actions also require authorization and origin/host checks as supported by framework configuration. Webhook routes use signature verification instead of browser CSRF.
- CORS deny by default; do not use wildcard origins with credentials. Public read endpoints should not be made cross-origin unless required.
- Keep secrets server-only: database credentials, Auth.js secret, Redis credentials, Cloudinary API secret, webhook secrets, and ad platform tokens never use `NEXT_PUBLIC_` variables. Validate all required environment values at boot with Zod, including URL/format and production-only requirements; fail startup explicitly on invalid configuration. `.env.example` contains placeholders only.

### C6. Uploads and exports

- Browser requests a narrowly scoped, short-lived signed Cloudinary upload authorization from an authenticated, permission-checked server endpoint. Restrict resource type to image, folder/prefix, transformations, and maximum bytes. Allowlist JPEG, PNG, and WebP based on decoded content; reject SVG, HTML, and unknown formats. Verify resulting asset ownership/public ID server-side before attaching it to a product.
- Export endpoints require explicit export permission and branch filters in the service query; log actor, purpose, filters, and record count without logging PII. Limit time range/row count and queue large exports. Delete or expire export artifacts.
- Before CSV output, neutralize cells whose first non-whitespace character is `=`, `+`, `-`, or `@` (including tab/CR/LF edge cases), using a tested standards-compatible escaping policy. Quote/escape CSV delimiters and quotes independently; formula neutralization is not CSV quoting. Generate PDFs from escaped text with a safe template; do not render untrusted HTML.

### C7. Webhooks and personal data

- Verify provider signature over the exact raw request bytes before JSON parsing or side effects. Use a timing-safe byte comparison and reject malformed signatures. The concrete signature format, header, timestamp tolerance, and retry semantics are provider-specific and must be confirmed from official documentation; none are assumed here.
- Enforce body-size and time limits. Where signed timestamps exist, reject stale/future events outside the approved replay window. Insert `(provider, externalId)` into `WebhookEvent` with payload hash before processing. A unique conflict is a duplicate; compare hashes and raise/alert on same ID with different body. Use transactional state changes and retry-safe handlers; never trust an unsigned provider status.
- Collect only necessary PII. Do not log full phone, address, request bodies, passwords, session IDs, tokens, or webhook secrets. Redact error-monitoring events and restrict support access.
- For Meta CAPI/TikTok matching, normalize then SHA-256 hash identifiers exactly as the platform's current official specification requires; transmit only approved fields over TLS and record consent/legal basis. Never persist raw ad-match payloads in logs. Verify platform-specific requirements before implementation.
- Proposed retention (to approve): abandoned/unconfirmed checkout PII 30 days; operational order/contact records 24 months after completion; security/audit and finance records per applicable Algerian legal/accounting retention obligations; expired rate-limit and webhook raw operational data minimized and purged on short schedules. Do not delete records subject to legal hold. Confirm applicable law and business policy before selecting final periods.

### C8. Data access, resilience, and operations

- Soft-delete catalog and operational business records; preserve accounting, inventory, order status, webhook idempotency, and audit trails. Enforce immutability for ledger and audit data at database permissions, not only conventions.
- No `queryRawUnsafe`. If raw SQL is essential for conditional inventory updates, use parameterized Prisma `$queryRaw`/`$executeRaw` tagged templates or a typed repository; never concatenate untrusted input.
- Run PostgreSQL backups with Neon PITR enabled at a retention window approved for the business. Document RPO/RTO, restrict restore credentials, encrypt exports, and conduct a restore drill at least quarterly in an isolated environment. Verify row counts, order/inventory invariants, and operational read/write readiness before declaring recovery.
- CI runs typecheck, lint, unit/integration tests, Prisma schema validation/migration checks, dependency vulnerability audit, and secret scanning. Pin dependencies/lockfile, review transitive high-risk updates, and deploy only from protected branches.
- Send sanitized errors and traces to an error-monitoring service; configure PII scrubbing, sampling, access controls, retention, and alerting. Avoid recording request bodies/SQL bind values. Monitor checkout failures, inventory conflicts, webhook retries, login throttles, and reconciliation variance.

## D. Security test plan

Tests must prove controls at service/route/database boundaries, not only component rendering. Use an isolated test database and deterministic clock/Redis test fixture.

| Control | Automated proof |
|---|---|
| Strict input/mass assignment | For each mutating action, submit extra keys such as `status`, `priceDzd`, `roleId`, `branchId`, `totalDzd`, and `stockDeductedAt`; assert rejection or fields ignored by explicit schema and persisted values remain server-derived. |
| Service-layer authorization | Invoke service functions directly with unauthenticated, insufficient-permission, denied override, and out-of-branch actors; assert no reads of protected PII or writes occur. Repeat via server action and route handler. |
| Branch scoping | Seed two branches and records; manager/warehouse users can access only assigned branch, including list, detail, update, export, stock transfer, and direct object-ID requests. Verify explicit global permission is needed for cross-branch queries. |
| Password/login protection | Verify Argon2id hashes and no plaintext persistence; wrong/unknown/disabled accounts have generic responses; Redis throttles by IP and account; lockout expires; password reset/revocation invalidates sessions. |
| Session cookie protections | Assert production cookie flags (httpOnly, secure, sameSite=lax), token rotation after login/privilege change, logout/revocation, expiry, and no session secret in client payload. |
| CSRF/CORS/headers | Mutating routes reject foreign/missing Origin; approved origin succeeds; webhook signature path is separately tested; CORS preflight denies unapproved origins; response CSP/security headers match approved policy. |
| Price, coupon, shipping integrity | Alter client price/discount/shipping/total; assert calculated database total uses current server values. Test expired/ineligible coupon, min subtotal, cap, concurrent usage-limit race, and integer DZD rounding policy. |
| Idempotency and duplicate window | Re-submit same key and payload concurrently: one order/stock effect and stable result. Same key/different payload conflicts. Same phone/items within the configured heuristic window is challenged/flagged without silently duplicating or losing legitimate orders. |
| Stock confirmation | Concurrent confirmations for last unit yield one success, no negative stock, one sale movement, and all-or-nothing transaction. Assert no deduction at NEW and assignment/branch recorded at CONFIRMED. |
| Cancel/return replay | Cancel or return before deduction does not add stock; repeated transition restores at most once; restoration only for deducted, returned/resalable quantities; audit/status/movement flags commit atomically. |
| DB constraints/immutability | Migration integration test proves negative StockLevel and nonpositive movement insert fail. App DB role cannot UPDATE/DELETE stock movement or audit rows; compensating entry is allowed. |
| Tracking privacy/anti-enumeration | Correct code+phone returns only approved fields; wrong code and wrong phone have identical shape/status; no address/internal ID; rate limits trigger on IP and keyed phone attempts. |
| Upload validation | Reject SVG, spoofed MIME, oversized content, unauthorized user, expired signature, wrong Cloudinary folder/public ID; accept only allowed decoded image formats and verify stored references. |
| CSV/PDF export | Permission and branch filters enforced; audit entry written; cells beginning with whitespace then each formula marker and control-character variants are neutralized; quoting/newlines cannot add an executable cell; export size/time bounds enforced. |
| Webhook security | Invalid signature, malformed signature, stale timestamp (when supported), and oversized body are rejected before side effects. Duplicate event is idempotent; same `(provider, externalId)` with changed payload hash is alerted/rejected. |
| PII hygiene | Capture test logs and monitoring payloads for checkout/login/webhook errors; assert no phone/address/password/token/body leaks. Verify analytics adapter hashes normalized identifiers and sends only allowlisted properties. |
| Wilaya/commune dataset | Import validator rejects duplicate codes/orphan communes and accepts changing counts; repeated upsert is idempotent; no test assumes 58 wilayas; source revision/checksum is retained. |
| Backup/recovery and supply chain | CI validates Prisma schema and migrations, dependency/secret scans; scheduled restore-drill job verifies restored invariants and documented recovery objective. |

## E. Assumptions and open questions

### Assumptions used for this design

1. Cheraga and Bab Hassen are initial independently managed branches; identifiers and count remain data-driven.
2. Orders can be submitted without stock deduction; an authorized confirmation selects one fulfillment branch and is the only initial stock deduction point.
3. One shipment per order is sufficient for the first release. Split shipments/partial line returns require a later data-model extension before implementation.
4. Admin roles are seeded (`OWNER`, `ADMIN`, `MANAGER`, `SALES`, `WAREHOUSE`, `ACCOUNTANT`, `VIEWER`) but permission keys remain data-driven for controlled extension.
5. A `PICKUP` delivery selection identifies the customer pickup branch separately from the branch fulfilling the order.
6. Only integer Algerian dinars are stored. Any percentage discount or external currency conversion must have an explicit, deterministic integer rounding rule.
7. Yalidine/ZR Express integrations are deliberately unspecified. Provider signing, API endpoints, statuses, COD statement formats, and retry behavior require official documentation and validation before implementation.
8. Full official wilaya/commune source must be acquired and verified; no wilaya count or fabricated dataset is assumed.
9. Proposed PII retention periods are placeholders pending legal/accounting review.
10. The eventual implementation may use raw parameterized SQL for atomic conditional stock updates where Prisma's update API cannot express the predicate safely.

### Decisions needed before implementation

1. What are the approved currency rounding rules for percentage coupons, and can coupons apply to shipping?
2. What is the checkout idempotency token issuance/lifetime, and what exact duration/criteria should the duplicate-order warning window use?
3. Does confirming an order require a manual branch selection, or should the service choose based on stock, destination, and workload? What tie-break policy applies?
4. Should pickup branch always equal fulfillment branch, or may a branch fulfill stock transfers to another pickup branch?
5. Are stock reservations needed after submission, and if so, what expiry/release policy applies? This design currently has no reservation at submission.
6. Can managers approve expenses/transfers, and what amount thresholds or two-person controls should apply? May any non-owner administer users?
7. Which permission keys are permitted for per-user overrides, who can grant them, and should deny overrides always take precedence?
8. What are the final duplicate window, login throttling/lockout thresholds, public tracking limits, and rate-limit response policy?
9. What are approved retention periods, data-subject request process, consent requirements, and applicable Algerian legal/accounting obligations?
10. Which official, licensed source and update cadence will provide complete Arabic/French wilaya and commune data?
11. What are the verified contracts and credentials/operations contacts for each delivery provider, Cloudinary, ad platform, email/SMS, Turnstile, and error monitoring?
12. What are the target RPO/RTO, Neon PITR retention, Vercel deployment regions, and allowed data residency constraints?
13. Should customers receive a confirmation message by SMS/WhatsApp, and what consent, provider, templates, and delivery-failure behavior apply?
14. Are customer phone numbers shared across branches, and which roles may view/export full phone and delivery address?
15. What is the return/exchange policy, including partial returns, damaged/non-resalable items, restocking approval, and COD refund handling?

**Approval gate:** No application implementation should begin until these assumptions and the open decisions—especially stock/branch selection, permissions, retention, official administrative-area data, and carrier contracts—are reviewed and approved.
