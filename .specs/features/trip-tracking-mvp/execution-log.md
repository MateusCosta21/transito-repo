# Execution Log

## T38 — Upload background points outside the WebView

- Physical-device evidence: the current production trip received seven points for 135 seconds, then no points after the app yielded foreground to Waze.
- Root cause: the foreground location service continued outside the WebView, but persistence and HTTP upload were executed only by its JavaScript callback, which the device suspended in background.
- Correction: an Android plugin observes the native service location broadcast, stores pending points in private preferences and uploads them through native HTTPS; Java and JavaScript derive the same UUID from the GPS timestamp so simultaneous foreground delivery remains idempotent.
- Recovery behavior: non-2xx/network failures retain the batch; a later location/configuration retries it, while accepted/rejected acknowledgements and finished-trip conflicts remove already resolved points.

## T37 — Decouple finish from native GPS shutdown

- Physical-device evidence: after the JSON request-shape fix, tapping Finish could still remain blocked while the foreground GPS service was being stopped.
- Root cause: manual and automatic completion awaited the native `stop()` promise before sending the finish request; a stalled Android service shutdown prevented the API call entirely.
- Correction: detach the watch reference and start service cleanup as best-effort, then send finish immediately; the Android version advances to 1.3/code 4.
- Evidence target: a component test leaves `stop()` unresolved forever and still requires the finalized detail screen plus the exact trip ID sent to `finishTrip`.

## T36 — Finalize through Capacitor native HTTP

- Physical-device evidence: repeated Finish attempts left the trip active with the generic retry message.
- Root cause: production logs showed CapacitorHttp forwarding an empty POST with an unsupported content type, so Fastify rejected it before the finish route executed.
- Correction: finish now carries the explicit JSON body `{}`, which produces deterministic `application/json`; the Android version advances to 1.2/code 3.
- Recovery evidence: the same production trip finalized through this exact request shape with all 477 points preserved, 6.53 km, 26 minutes and one stop; `/active` returned 204 afterward.

## T35 — Preserve the trip across the Android Waze handoff

- Physical-device evidence: no persistent notification appeared and returning from a complete Waze journey showed a blank start form, proving the in-memory movement preparation was not durable while Android suspended the WebView.
- Root cause: location permission was granted before the background plugin started, bypassing that plugin's Android 13 notification-permission request branch; destination/movement preparation existed only in the Start page closure.
- Correction: a native permission plugin requests `POST_NOTIFICATIONS`; native start resolves and persists the destination/trip first; the active page starts the foreground watch and only then hands the screen to Waze.
- Trade-off: Android records the start immediately before the visible Waze handoff instead of waiting for a background JavaScript movement callback; stationary uncertainty filtering still protects metrics.

## T34 — Discriminate the Waze completion barrier

- Re-verifier finding: the deferred-Waze test used an immediately successful negative `waitFor`, so removing `await navigationOpened` survived the mutation sensor.
- Correction: after coherent movement, the test drains the callback's pending microtasks/macrotask while Waze remains unresolved, then asserts zero API starts before releasing the launcher promise.
- Evidence target: the real barrier passes; removing it reaches `startTrip` before the negative assertion and is killed.

## Validation gate command correction

- Verifier finding: the test commands attempted to run source-only npm scripts inside intentionally minimal runtime images that contain compiled artifacts but no root workspace manifest, so Docker returned `ENOENT /workspace/package.json` before any test could execute.
- Correction: unit/check gates now run from the checked-out workspace; integration accepts an explicit dedicated PostGIS URL; Docker remains responsible for image builds and the full browser topology.

## T33 — Serialize Waze launch before trip creation

- Verifier finding: the background watch was registered before awaiting Waze, allowing an unusually fast movement callback to create the API trip while the native launcher promise was still pending.
- Correction: movement waits on an explicit navigation-open barrier; a failed launcher stops the preparation watch and never releases API creation.
- Evidence: the native component test holds Waze on a deferred promise, emits coherent movement, asserts zero start calls, then resolves navigation and asserts the exact trip payload.

## T32 — Verify arrival persistence before automatic finish

- Verifier finding: a successful queue flush acknowledges both accepted and rejected point IDs, while the active page previously treated any non-conflict flush as sufficient to finish at the destination.
- Correction: automatic finalization now requires the refreshed server snapshot to contain the exact arrival `clientPointId`; rejected destination readings leave tracking and the trip active.
- Evidence: the accepted-arrival component fixture returns the exact persisted ID before asserting finalization; a paired rejected-arrival test asserts no finish, no watch stop and the active heading remains visible.

## T28–T31 — Native driving lifecycle correction

- User evidence: the APK incurred a browser-style Waze handoff, marked the trip active before driving, required manual arrival and reported 4.3 km/h while stationary.
- Metrics: displacement must exceed both 10 m and combined positional uncertainty before contributing distance or speed; the exact 1.19 m/s stationary fixture produces zero distance/average/maximum speed.
- Native flow: Android opens installed Waze through `waze://`, keeps a foreground-service GPS notification, patches fetch through native HTTP, resolves the typed address through Android Geocoder and creates the API trip only after coherent movement of at least 15 m and 1.5 m/s.
- Arrival: an accepted point with accuracy at most 30 m, speed at most 2 m/s and distance at most 60 m from the resolved destination is persisted before idempotent automatic finalization; manual finish remains.
- Evidence: API metric tests 32/32; web 72/72; strict API/web checks and builds passed; dependency audit remained zero; Capacitor sync discovered all three native plugins; Android debug assembly with API 35/JDK 21 completed 168 tasks successfully.

## T27 — Isolated HTTPS VPS deployment

- Discovery: Ubuntu 24.04 VPS with 1 vCPU, 4 GB RAM and 43 GB free already runs the unrelated `petfind` Compose stack on port 80; its containers and files remain untouched.
- Design: a separate Compose project publishes only Caddy on 443 TCP/UDP; PostGIS, API and web have no host ports. The temporary staging hostname resolves directly to the VPS and Caddy uses automatic HTTPS through TLS-ALPN, so the legacy port-80 service can coexist.
- Local configuration gate: Compose interpolation passed; inspection proved zero published ports for database/API/web and only 443 for the proxy; the pinned Caddy 2.11.4 image validated the Caddyfile successfully.
- Deployment: the tracked tree was installed at `/opt/diario-de-estrada`; the database password was generated on the VPS and retained only in `.env.production` with mode 600. Migrations completed and repeated with exit 0; database, API and web became healthy.
- Public evidence: the trusted HTTPS staging endpoint returned `200` for the web shell, `200 {"status":"ok"}` for `/health/live`, `200` with PostGIS 3.4 ready for `/health/ready`, and `204` for the empty active-trip endpoint. TLS verification returned zero errors.
- Isolation evidence: container inspection showed no host binding for production database, API or web and only 443 TCP/UDP for Caddy. All five legacy `petfind` containers remained running, its PostgreSQL remained healthy and its existing port-80 response remained reachable.

## T26 — Start while waiting for precise GPS

- User report: desktop browser location remained too coarse and the previous actionable error still blocked trip creation.
- Decision: a valid coarse initial reading creates the `ACTIVE` trip and anchors its start, but is not inserted into `trip_locations`; route, distance and metrics still use only readings with accuracy up to 50 m.
- UI behavior: the start page navigates normally; the active page explains that the trip has begun while awaiting precise GPS and filters coarse watch samples before the durable queue.
- Evidence: shared/API unit 31/31, real PostGIS integration 38/38, web 64/64, strict checks/build/format/audit pass, rebuilt Compose healthy and Playwright 6/6 including a 5,000 m coarse start followed by a 10 m accepted point and successful finish.
- Independent verification: PASS, 8/8 exact outcomes and 1/1 boundary mutation killed; unchanged Playwright rerun passed 6/6 after one documented transient timeout in the legacy offline scenario.

## Initial GPS error diagnosis and recovery copy

- User report: the start screen incorrectly blamed the connection after four real `400` responses.
- Diagnosis: live Nginx/API logs showed `POST /api/v1/trips` reaching the service and being rejected as `LOCATION_INVALID`; all containers were healthy, so connectivity was not the cause.
- Correction: readings with invalid or greater-than-50-metre accuracy are stopped before the API call; API location rejections and location-provider timeouts now show actionable GPS guidance, while genuine transport failures retain the connection message.
- Evidence: 63/63 web tests, strict web check/build, healthy rebuilt Compose service and 5/5 mobile Playwright scenarios passed.
- Independent verification: PASS, 6/6 exact outcomes and 4/4 targeted mutations killed, including zero, non-finite and above-limit accuracy plus error-type discrimination.

## Destination address UX correction

- User feedback: manual latitude/longitude is not a viable destination input for drivers.
- Decision: one required “Para onde você vai?” field stores a trimmed place/address label; official Waze `q` resolves it, while `ll` remains a coordinate-only compatibility fallback.
- Contract/persistence: destination label or a complete coordinate pair is valid; PostgreSQL retains label-only destinations with a null geography and maps them back through history/detail.
- Evidence: web 58/58; API 28/28 unit plus 37/37 PostGIS integration; strict checks/build/Prettier pass; rebuilt Compose Playwright 5/5 asserts the exact address payload and Waze URL with no destination coordinate controls.
- Independent verification: PASS, with 7/7 exact outcomes, 128/128 automated checks and 3/3 targeted mutations killed; format, check, build and audit also passed with zero vulnerabilities.

## Verification correction — TRIP-04, TRIP-14 and formatting

- Trigger: independent validation reported missing conjunctive assertions for active-trip metrics, an incorrect hard-coded structured rejection reason, and a failing repository Prettier gate.
- Changes: active UI tests now assert the heading, controlled live clock, distance, moving/stopped time, stop count, accepted-only map and finish action before and after snapshot refresh; ingestion now preserves typed domain rejection reasons and emits privacy-safe `location_rejected` logs, while schema-level low accuracy logs `LOW_ACCURACY` before returning the existing `400`; a logger-stream integration test discriminates both reasons and asserts no coordinate fields; the declared formatter was applied repository-wide.
- Evidence: strict checks/build passed; web 57/57; API 26/26 unit plus 36/36 PostGIS integration; Playwright 5/5 against rebuilt Compose; repeat migration and live/ready/web health passed; Capacitor build/sync and foreground-only manifest inspection passed; Prettier check and audit (zero vulnerabilities) passed.
- Scope: no API response shape/status change, no test weakening and no Android background behavior added.
- Independent re-verification: PASS at `bf9dc41`; 3/3 prior gaps resolved, 124 checks passed with 0 failed/skipped, audit zero, Playwright 5/5 and the corrected active-metric discrimination sensor was killed 1/1. Full evidence is in `validation.md`.

## T25 — Document operation and architecture

- Assumptions: Docker Compose v2 is the only prerequisite for operating the web MVP; Node/npm and Android Studio/JDK are optional development/native tools; `.env` is local and never committed; background Android tracking remains future work.
- Files: root `README.md`, task/spec/STATE metadata and this log.
- Success: a clean operator can configure, start and verify db/migrations/API/web on ports 5432/3000/4310 using documented Docker commands, and can find exact test, API, architecture, formulas, security, limitations and Android-roadmap guidance.
- Gate: Build (`docker compose build`, strict API/web checks and documentation command verification) plus zero-vulnerability audit.
- Gate result: all Compose images built with 0 dependency vulnerabilities; API and web strict checks passed; repeated migration exited successfully; documented live/readiness/web health curls returned `ok`, PostGIS 3.4 `ready` and `healthy`; README Prettier check and `git diff --check` passed; `npm audit --json` reports 0 vulnerabilities.
- Sufficiency evidence: Docker-only clean start, health verification and safe shutdown/data reset are documented at `README.md:5-38`; exact ports/env rationale at `:40-50`; component/data architecture at `:52-71`; GPS, Haversine, duration, stop and speed formulas at `:73-84`; complete API surface at `:86-99`; isolated PostGIS and browser test commands at `:101-132`; no-secret/runtime security boundaries at `:134-142`; Capacitor operation and concrete background roadmap at `:144-158`; limitations at `:160-166`.
- Necessity evidence: every section maps directly to T25 done-when and TRIP-12/13/14; destructive volume removal is explicitly labeled, native prerequisites are separated from Docker-only web operation, and no unverified deployment or background capability is claimed.
- Adequacy verdict: sufficient and operationally verified; a clean operator needs only `.env` plus Docker Compose for the web stack, while optional local/native tooling and future Android background work are clearly bounded.

## T24 — Add browser acceptance tests

- Assumptions: Playwright shares the web service network namespace and uses the browser-trusted `http://localhost:8080` origin; each test defensively finalizes an inherited active demo trip; browser GPS is controlled through Chromium geolocation and real requests traverse Nginx, Fastify and PostGIS.
- Files: Playwright config/mobile specs, root test dependency/scripts/lockfile, Compose runner image, Nginx API proxy, task/spec metadata and this log.
- Success: real mobile tests assert start payload/persisted points/active/finish/history/detail, denied GPS without mutation, durable offline retry, Waze active-state preservation and dark preference after reload.
- Gate: Full Browser (`docker compose run --rm e2e npm run test:e2e`) against healthy Compose services, plus zero-vulnerability audit.
- Gate result: 5/5 serial Pixel 7 browser scenarios passed against the healthy Compose stack; 57/57 web unit/component tests, strict web check and production build passed; `npm audit --json` reports 0 vulnerabilities.
- Sufficiency evidence: exact browser GPS and start payload at `tests/browser/trip-mobile-flow.spec.ts:20-43`; accepted points, persisted finished status/summary and reopened history detail at `:50-63`; denied permission with `204` active state at `:66-71`; offline pending count/retry and persisted points at `:74-82`; intercepted pre-redirect exact Waze URL plus persisted `ACTIVE` state at `:85-92`; dark preference across reload at `:95-97`.
- Necessity evidence: the five scenarios map directly to T24 and TRIP-01 through TRIP-15 acceptance paths. The unit regressions cover only failures exposed by the real flow: browser-denied `getCurrentPosition` recovery and suppression of the watch replay whose duplicate timestamp would invalidate an entire ordered batch.
- Adequacy verdict: sufficient, non-shallow, necessary and full-stack-real; no endpoint is mocked, all persisted-state assertions query Fastify/PostGIS, external Waze navigation is intercepted before redirect solely to assert the exact emitted contract, and no test is skipped or weakened.

## T23 — Configure Capacitor and Android scaffold

- Assumptions: application ID is `br.com.diariodeestrada.app`; `dist` is the Vite output; Android requests only coarse/fine foreground location; API endpoints are injected at web build time and production HTTPS is required.
- Files: Capacitor config/scripts/dependencies, generated Android platform, native boundary notes, lock/root tar security override, task/spec metadata and this log.
- Success: webDir is `dist`, build+sync succeeds, manifest contains foreground location only, no background service/permission exists, and future native work is explicit.
- Gate: Build plus Capacitor sync, strict checks and zero-vulnerability audit.
- Evidence: Capacitor resolved consistently at core/android `7.4.3`, CLI `7.6.8` and geolocation `7.1.5`; Vite production build and `cap sync android` passed; 55/55 web tests and strict web check passed; manifest inspection found coarse/fine foreground permissions and no background permission; `npm audit` reported zero vulnerabilities. Native Gradle assembly was attempted but the host has no JDK (`JAVA_HOME`/`java` absent), so the specified web build gate is the recorded build evidence.

## T22 — Add settings, theme and Waze integration

- Assumptions: theme preference key is `trip-theme`; `system` follows `prefers-color-scheme`; Waze opens through a pure URL/action with no trip API dependency; active destination is retained locally after successful start solely for navigation.
- Files: theme provider/tests, settings page/test, Waze helper/test, active/start integration, main/page barrel, theme/settings CSS, task/spec metadata and this log.
- Success: light/dark/system behavior and persistence, disclosed tracking/privacy/background values, exact encoded Waze URL and trip-state-independent opening are asserted; phase Build gate passes.
- Gate: Build plus all web tests and audit.
- Gate result: 55/55 web tests, strict check and production build passed; `npm audit` remains 0 vulnerabilities.
- Sufficiency evidence: explicit dark/light persistence and applied state at `ThemeProvider.test.tsx:13-14`; restored system-dark state at `:18-19`; exact encoded URL/opener contract at `waze.test.ts:7,12`; active Waze opening with no finish/state transition at `ActiveTripPage.test.tsx:76-79`; all tracking/privacy/background values and dark selection at `SettingsPage.test.tsx:11-14`.
- Necessity evidence: assertions map 1:1 to TRIP-11/15 and T22 modes/settings/action; active-state preservation observes the real page and finish mutation boundary.
- Adequacy verdict: sufficient, non-shallow, necessary and component-matrix conformant; dark mode uses tinted asphalt/sand tokens rather than generic neon styling.

## T21 — Build trip summary, map and timeline

- Assumptions: detail is rendered exactly from persisted API fields; a resume event follows each stop except after the trip end; zero speed is unavailable for sparse trips and omitted rather than presented as a measured fact.
- Files: detail page/timeline/test, page barrel, detail CSS, task/spec metadata and this log.
- Success: complete/partial metrics, factual summary omission, marker inputs, chronological events, loading/404 and tile failure states are asserted.
- Gate: Quick Web with strict web check.
- Gate result: 49/49 web tests and strict check passed.
- Sufficiency evidence: every complete metric/summary value at `TripDetailPage.test.tsx:29-30`; exact map inputs and chronological event names at `:31-32`; sparse omissions at `:36-37`; loading at `:40`; missing detail/action at `:43-44`; map failure with retained summary at `:48-49`.
- Necessity evidence: all assertions map to T21/TRIP-08/09 complete, partial, loading, missing and tile-failure criteria; no unavailable data is fabricated.
- Adequacy verdict: sufficient, non-shallow, necessary and component-matrix conformant; persisted values are asserted field-by-field and timeline semantics come only from persisted timestamps.

## T20 — Build trip history

- Assumptions: API order is authoritative newest-first; pagination appends opaque-cursor pages; origin/destination coordinate fallbacks are factual and localized.
- Files: Trips page/test, page barrel, history CSS, task/spec metadata and this log.
- Success: exact ordered card fields and navigation, teaching empty action, visible loading, retry recovery and pagination are component-tested.
- Gate: Quick Web with strict web check.
- Gate result: 44/44 web tests and strict check passed.
- Sufficiency evidence: newest-first order, all card values and navigation at `TripsPage.test.tsx:21-23`; teaching empty state/action at `:28-29`; exact loading status at `:33`; retry recovery and request count at `:38-39`; cursor/limit/signal pagination at `:44-45`.
- Necessity evidence: all five tests map to T20/TRIP-10 populated, empty, loading, failure and pagination criteria.
- Adequacy verdict: sufficient, non-shallow, necessary and component-matrix conformant; cards are flat, touch-safe journal rows with visible focus inherited from the shell.

## T19 — Build the active trip experience and live map

- Assumptions: accepted server snapshots remain authoritative; every watched sample is durably queued before flush; after acknowledgement the active snapshot is re-read; Leaflet tile failure never removes textual metrics.
- Files: active page/map modules and tests, Leaflet entry/styles/dependencies, page barrel, active CSS, task/spec metadata and this log.
- Success: live metrics follow accepted snapshots, path conversion consumes accepted points only, watch stops on finish/unmount, and pending/offline/map/background limitations are accessible.
- Gate: Quick Web with strict web check.
- Gate result: 39/39 web tests, strict check and production build passed; audit remains 0 vulnerabilities.
- Sufficiency evidence: accepted metrics/path and durable queue-before-refresh at `ActiveTripPage.test.tsx:43-47`; unmount cleanup at `:51`; finish cleanup/exact trip ID/navigation at `:55-56`; background/map failure with retained metric at `:60-62`; offline/pending state at `:68-69`; accepted-point-only coordinate mapping at `TripMap.test.ts:12`.
- Necessity evidence: all assertions map to T19/TRIP-03/04/13 visible lifecycle and failure states; exact state and coordinates are asserted.
- Adequacy verdict: sufficient, non-shallow, necessary and component-matrix conformant; Leaflet receives only server-accepted points and the UI remains useful without tiles.

## T18 — Build Home and start-trip flow

- Assumptions: destination requires label and numeric coordinates in this GPS-first MVP because no geocoder is approved; greeting uses the demo identity; an already active trip redirects to its tracking view.
- Files: Home/Start pages, shared page intro/barrel, start component tests, App shell test wrapper, presentation CSS, task/spec metadata and this log.
- Success: initial GPS precedes the exact API payload; loading, denied, network and active states are visible; denied GPS creates no trip; destination bounds use shared schema semantics.
- Gate: Quick Web with strict web check.
- Gate result: 33/33 web tests and strict check passed.
- Sufficiency evidence: GPS-before-request ordering and exact nested payload at `StartTripPage.test.tsx:40-41`; disabled locating state at `:47`; denied actionable error/no mutation at `:53-54`; exact network recovery copy at `:60`; active redirect/no GPS at `:65-66`; coordinate-bound error/no mutation at `:73-74`.
- Necessity evidence: each of the six tests maps to T18/TRIP-01/10/11; state assertions observe UI and mutation payload/state rather than call count alone.
- Adequacy verdict: sufficient, non-shallow, necessary and component-matrix conformant; the `frontend-design` guidance produced a deliberate editorial form with visible labels and mobile targets.

## T17 — Implement the durable point queue

- Assumptions: accepted and explicitly rejected point IDs are both server acknowledgements; network/5xx errors preserve the full batch for later retry; `409` pauses that trip until the UI resolves its state.
- Files: durable queue module/test, fake IndexedDB test dependency/lockfile, task/spec metadata and this log.
- Success: persistence across instances, chronological batching, acknowledgement-only deletion, idempotent enqueue/retry and conflict pause are asserted against a real IndexedDB API implementation.
- Gate: Quick Web with strict web check.
- Gate result: 27/27 web tests and strict check passed; audit remains 0 vulnerabilities.
- Sufficiency evidence: persistence/idempotent enqueue at `local-point-queue.test.ts:28-34`; chronological exact batch, union acknowledgement and sole pending record at `:43-47`; identical retry payload at `:58-59`; conflict result plus retained point at `:66-67`.
- Necessity evidence: all queue assertions map directly to TRIP-02/03 and T17's offline, partial acknowledgement, retry and conflict cases.
- Adequacy verdict: sufficient, non-shallow, necessary and matrix-conformant; real IndexedDB semantics are exercised and output plus durable state are asserted.

## T16 — Implement the typed web API client

- Assumptions: the browser reaches the API through same-origin `/api` in containers and `VITE_API_URL` in development; `204` means no active trip; invalid server payloads are dependency failures, never trusted data.
- Files: web API client/query modules and tests, query provider entry, web dependencies/lockfile, shared exported inferred response types, task/spec metadata and this log.
- Success: exact request bodies and parsed responses, `204 -> null`, abort propagation, stable API envelopes and mutation cache invalidation are covered by unit tests.
- Gate: Quick Web (`npm run test:unit -w @trip/web`) with strict web check.
- Gate result: shared build, 23/23 web tests and strict web check passed; `npm audit` remains 0 vulnerabilities.
- Sufficiency evidence: exact start response/body at `trip-api-client.test.ts:43-47`; `204 -> null` at `:52`; abort signal and error at `:59-60`; complete stable envelope at `:68-70`; malformed success rejection at `:77`; all three invalidation keys at `queries.test.tsx:29-31`.
- Necessity evidence: every assertion maps to T16 done-when/TRIP-01/04/07/10/14; no HTTP-library behavior or speculative case is tested.
- Adequacy verdict: sufficient, non-shallow, necessary and matrix-conformant; returned fields and cache state operations are asserted explicitly.

## Cross-cutting security remediation

- Trigger: the T5/T6 Docker build audit reported vulnerable direct versions of Fastify, React Router and Vitest.
- Changes: Fastify `5.11.3`, React Router DOM `7.18.2`, Vitest `3.2.7`; Fastify 5.11's `unknown` error contract is narrowed without `any` before status/validation access.
- Gate result: `npm audit --json` reports 0 vulnerabilities; API 26/26 unit + 35/35 PostGIS integration, web 16/16 unit, shared/API/web checks and web production build all pass.
- Adequacy: patch/minor-compatible dependency remediation only; no feature behavior or test assertions changed.

## T1 — Configure the monorepo and quality baseline

- Assumptions: npm 10 workspaces are the package boundary; Node 20 is the runtime baseline; `.env.example` contains non-secret development placeholders and documents canonical units.
- Files: `package.json`, `package-lock.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.dockerignore`, `.env.example`, task metadata.
- Success: npm parses the workspace configuration, TypeScript/ESLint/Prettier configs load, ignored secret/build/module patterns are verified, and the root quality scripts are deterministic.
- Gate: configuration syntax only because Docker images do not exist before T4 (`SPEC_DEVIATION` allowed explicitly by T1).
- Gate result: `npm pkg get`, JSON parsing, `node --check eslint.config.mjs`, ignore checks, and `git diff --check` passed. `package-lock.json` could not be generated because registry access requires approval; direct dependency versions remain pinned and T4 will generate/verify the lock through the Docker-backed build.
- Adequacy: no feature tests are specified for this configuration-only task; every done-when item was inspected directly. No test was added beyond the spec.

## T2 — Define shared API contracts and runtime schemas

- Assumptions: transport timestamps are offset-aware ISO 8601 strings; the approved `GPS_MAX_ACCURACY=50 m` and batch limit 100 are shared protocol limits; response metrics use metres, milliseconds and metres per second.
- Files: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/contracts.ts`, `packages/shared/src/index.ts`, `apps/api/package.json`, `apps/api/test/unit/shared-contracts.test.ts`, task metadata.
- Success: strict Zod contracts infer types without `any`; exact valid payloads pass and every specified coordinate, timestamp, accuracy, batch and pagination boundary fails.
- Gate: Quick API (`docker compose run --rm api npm run test:unit`), adapted before T4 to the equivalent package runner if Docker Compose is not yet defined.
- Gate result: `npm ls --depth=0`, shared build/check and API unit gate passed; 15/15 tests.
- Sufficiency evidence: valid full payload → `apps/api/test/unit/shared-contracts.test.ts:23` — `expect(...).toEqual(validLocation)`; every coordinate/timestamp/accuracy invalid boundary → line 35 — `expect(...success).toBe(false)`; strict unknown field → line 39 — `expect(...success).toBe(false)`; maximum/empty/oversized batches → lines 50, 56, 61; pagination default/bounds → lines 67, 71. Each asserted value matches T2 done-when, TRIP-01/02/14 and the listed API bounds.
- Necessity evidence: lines 23/35/39 map to validated strict location payloads; lines 50/56/61 map to the batch bound; lines 67/71 map to pagination in the task. All tests map to a contract criterion; none test library behavior.
- Adequacy verdict: sufficient, non-shallow, necessary, and conformant to the test matrix; no project-local test guideline existed.

## T3 — Create the PostGIS schema and migrations

- Assumptions: forward-only SQL migrations are immutable after application; one deterministic demo user is seeded; all spatial points are `geography(Point,4326)` and database constraints enforce active-trip/idempotency invariants.
- Files: `infra/database/migrations/001_initial_schema.sql`, `apps/api/src/infrastructure/database/migrate.ts`, `apps/api/test/integration/migrations.test.ts`, API package/TypeScript metadata, lockfile and task metadata.
- Success: a clean PostGIS database migrates twice with one recorded migration; geography metadata is Point/4326; duplicate active trips and duplicate client point IDs fail with PostgreSQL unique violation `23505` without extra rows.
- Gate: Full API against an ephemeral PostGIS container; Compose is not defined until T4, so the equivalent commands use a temporary container (`SPEC_DEVIATION` in orchestration only, not behavior).
- Gate result: API build/check and 15/15 unit tests passed; privileged localhost integration gate passed 4/4 against PostGIS 16/3.4. The first sandboxed localhost attempt failed with `EPERM`, then passed unchanged with the required network permission.
- Sufficiency evidence: repeatability → `apps/api/test/integration/migrations.test.ts:23` — `expect(...count).toBe(1)`; geography Point/4326 → line 34 — `expect(...).toEqual({ type: 'Point', srid: 4326 })`; one active trip → line 49 — `rejects.toMatchObject({ code: '23505' })`; idempotency uniqueness/no extra row → lines 67/72 — unique violation plus `expect(...count).toBe(1)`.
- Necessity evidence: line 23 maps to clean/repeated migration; line 34 maps to geography storage; line 49 maps to unique active-trip constraint; lines 67/72 map to `clientPointId` idempotency. All are explicitly required by T3/TRIP-02/05/06/12.
- Adequacy verdict: sufficient, non-shallow, necessary, and integration-real; no speculative assertions or project-local testing guideline.

## T4 — Build the Docker Compose environment

- Assumptions: Node 20 Alpine and PostGIS 16/3.4 are the runtime baselines; Nginx unprivileged listens on 8080; Compose requires a caller-provided database password and only the database persists data.
- Files: `docker-compose.yml`, `apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/web/nginx.conf`, `apps/web/static/index.html`, API migration script path, task metadata.
- Success: Compose config resolves with the documented ports; images build; runtime users are non-root; db/migration/web health wiring is valid.
- Gate: Build. API startup health is deferred to T5 because its server is created by the next approved task; this sequencing limitation is recorded as `SPEC_DEVIATION` and rechecked in T5.
- Gate result: Compose config parsed; API/migration/web images built; API image reports user `node`, web image user `101`; API/shared checks passed.
- `SPEC_DEVIATION`: the T4 healthcheck declarations and dependency conditions are present, but the API process cannot become healthy until T5 adds `server.ts`. Reason: the approved dependency chain defines T5 after T4. The complete live stack gate is mandatory in T5.
- Adequacy: no tests are specified for infrastructure. Direct evidence covers image build, Compose validation and non-root users; database/API/web health wiring is declarative and startup evidence is deferred explicitly. No out-of-spec tests exist.

## T5 — Bootstrap the Fastify API

- Assumptions: liveness proves the process loop only; readiness executes `PostGIS_Version()`; health routes are exempt from rate limiting while all other routes are protected; internal failures do not expose implementation details.
- Files: API config/database/http/server modules, `apps/api/test/integration/app.test.ts`, API package/lockfile, task metadata.
- Success: environment validation fails before listen; live/ready success and dependency failure return exact statuses; validation/rate errors contain stable code and request ID; authorization/cookie/database URL values are redacted.
- Gate: Full API plus complete Compose build/start/health verification to close the T4 sequencing deviation.
- Gate result: API check passed; 15/15 unit and 10/10 PostGIS-backed integration tests passed (7 runtime + 4 migration); Compose reports db/API/web healthy; `/health/ready` returned `200` with PostGIS 3.4. The T4 startup deviation is closed.
- Sufficiency evidence: invalid/ambient env → `apps/api/test/integration/app.test.ts:34` and `:38-48`; live/ready values → lines 64-67; dependency `503` envelope → lines 78-85; validation status/code/request ID → lines 101-105; rate limit status/code → lines 119-120; log secrets absent and redaction present → lines 148-150.
- Necessity evidence: env assertions map to fail-fast container startup; lines 64-85 map to health semantics; lines 101-120 map to stable validation/rate errors; lines 148-150 map to TRIP-14 privacy. No test exceeds T5/TRIP-12/14.
- Adequacy verdict: sufficient, non-shallow, necessary and conformant; Docker build reported dependency audit findings (one high/critical across the current tree), retained for dedicated dependency remediation rather than an unsafe forced upgrade.

## T6 — Bootstrap the React app and road-journal design system

- Assumptions: this task creates presentation shells rather than feature behavior; route copy is Portuguese; the approved editorial/solar road-journal direction uses Fraunces + Instrument Sans with robust fallbacks and external font loading that does not block content.
- Files: web package/TypeScript/Vite/HTML entry, app shell/routes/page shells, semantic CSS tokens, component test/setup, web Dockerfile, lockfile and task metadata.
- Success: all six main routes render; navigation exposes current/skip states; CSS is mobile-first from 320px, adds desktop composition, 44px+ targets, safe areas, visible focus and reduced motion; production image builds and remains non-root.
- Gate: Build (`docker compose build`, then API/web checks), including the 7-component-test route/accessibility suite.
- Gate result: 7/7 web component tests, TypeScript/ESLint check and Vite production build passed (33 modules, 170.84 kB JS / 55.99 kB gzip). React Router emitted only documented v7 opt-in warnings. Docker web build was initiated but its tool call was interrupted after the equivalent production build succeeded.
- Sufficiency evidence: each required route/heading → `apps/web/src/app/App.test.tsx:17` — `expect(...heading).toBeVisible()` over six cases; skip target → line 24 — `toHaveAttribute('href', '#main-content')`; labeled navigation/current route → lines 28/31. CSS inspection: 320px floor line 40; focus line 50; safe areas/touch targets lines 58/62/74/79; desktop adaptation lines 87-96; reduced motion line 97.
- Necessity evidence: six line-17 cases map 1:1 to the main route list; lines 24/28/31 map to accessible navigation; CSS inspection maps directly to T6's responsive/accessibility done-when. No test asserts visual implementation details beyond the spec.
- Adequacy verdict: sufficient, non-shallow, necessary and guideline-conformant. `frontend-design` drove the editorial hierarchy, rare signal-orange accent, semantic OKLCH palette, fluid type/spacing and non-card mobile composition.

## T7 — Implement platform location providers

- Assumptions: web permission queries may return prompt without triggering a system dialog; both baseline providers are foreground-only; samples preserve nullable speed/altitude; provider errors expose stable product codes and actionable Portuguese messages.
- Files: `apps/web/src/infrastructure/location/*`, web package/lockfile and task metadata.
- Success: platform selection is deterministic; browser/native samples preserve every contract field; web/native watches clear exact IDs; denial/unavailable/timeout normalize; absence of Geolocation is stable; no provider advertises or simulates background capture.
- Gate: Build, including web unit suite/check/build and API/shared checks.
- Gate result: 16/16 web tests passed across two files (9 provider + 7 shell); web TypeScript/ESLint, Vite production build, API check and shared check passed. Only React Router future-flag notices remain.
- Sufficiency evidence: web/native selector values → `apps/web/src/infrastructure/location/location-provider.test.ts:42` and `:52`; complete web sample/background false → lines 65-74; watched payload and exact cleanup ID → lines 93/95; denied/unavailable/timeout codes → line 112 over three cases; missing API unavailable → lines 117-119; native sample/watch/cleanup/background → lines 141-151.
- Necessity evidence: selector assertions map to TRIP-13 platform selection; sample fields and watches map to the `LocationProvider` contract/TRIP-01; stable errors map to T7 done-when; both background-false assertions enforce the explicit web/native foreground boundary. No browser-background behavior was added or tested.
- Adequacy verdict: sufficient, non-shallow, necessary and guideline-conformant. Payload assertions check values/state rather than call counts alone; all listed errors have dedicated cases.

## T8 — Implement GPS filtering and trip metrics

- Assumptions: domain inputs already contain syntactically valid ISO timestamps; maximum accepted accuracy is 50 m and maximum plausible derived speed is 60 m/s; explicit valid GPS speed participates in maximum speed while missing speed falls back to derived segment speed.
- Files: `apps/api/src/domain/trips/trip-metrics.ts`, `apps/api/test/unit/trip-metrics.test.ts`, task/spec metadata, this execution log.
- Success: exact fixtures cover empty, single, moving, missing-speed, outlier and low-accuracy paths; all metrics remain finite and non-negative.
- Gate: Quick API (`docker compose run --rm api npm run test:unit`).
- Gate result: 19/19 API unit tests passed across two files; API TypeScript/ESLint check passed.
- Sufficiency evidence: empty/single exact zeros → `apps/api/test/unit/trip-metrics.test.ts:27-28` — `expect(...metrics).toEqual(zero)`; exact movement metrics → lines 44-50, including `expect(...distanceMeters).toBeCloseTo(111.195, 3)` and every duration/speed/count; missing-speed fallback → line 58 — `expect(...maximumSpeedMps).toBeCloseTo(5.56, 2)`; low-accuracy/outlier rejection and finite non-negative output → lines 76-84 — exact accepted/rejected arrays, zero distance and finite/non-negative conjunction.
- Necessity evidence: lines 27-28 map to the sparse-point edge case; lines 44-50 map to TRIP-06 metric formulas; line 58 maps to the missing GPS-speed rule; lines 76-84 map to configured accuracy/outlier rejection and the T8 finite-value criterion. No assertion exceeds TRIP-06/T8.
- Adequacy verdict: sufficient, non-shallow, necessary and matrix-conformant; all payload fields required by the fixture are asserted by value and no project-local test guideline exists.

## T9 — Implement radius-duration stop detection

- Assumptions: explicit speed above 1.5 m/s breaks a candidate; absent speed uses derived speed; the configured small-radius center is the incremental arithmetic mean of latitude/longitude.
- Files: `apps/api/src/domain/trips/stop-detector.ts`, `apps/api/test/unit/stop-detector.test.ts`, task/spec metadata, this execution log.
- Success: exact fixtures prove 40 seconds is not a stop, 3 minutes is, radius/speed break candidates, and multiple stops retain chronological sequence, exact durations and expected centers.
- Gate: Quick API (`docker compose run --rm api npm run test:unit`).
- Gate result: 23/23 API unit tests passed across three files; API TypeScript/ESLint check passed.
- Sufficiency evidence: short stop rejection → `apps/api/test/unit/stop-detector.test.ts:24` — exact `toEqual([])`; three-minute stop fields/center → lines 28-37 — exact full-object equality; radius and speed breaks → lines 41-42 — exact empty arrays; ordered multiple stops/durations/centers/bounds → lines 53-61 — three exact value assertions.
- Necessity evidence: line 24 maps to TRIP-05 AC2; lines 28-37 map to AC1; lines 41-42 map to T9 candidate-break rules; lines 53-61 map to ordered multiple-stop done-when. Every assertion is bounded by T9/TRIP-05.
- Adequacy verdict: sufficient, non-shallow, necessary and matrix-conformant; complete stop payload values are asserted, with no project-local test guideline.

## T10 — Implement deterministic summary generation

- Assumptions: the generator accepts only calculated metrics and optional factual labels/maximum altitude; Portuguese output uses stable decimal formatting and explicit units; unavailable values are omitted rather than inferred.
- Files: `apps/api/src/application/trips/trip-summary-generator.ts`, `apps/api/test/unit/trip-summary-generator.test.ts`, task/spec metadata, this execution log.
- Success: complete, partial and zero-distance summaries have exact deterministic text; unavailable labels/speeds/altitude are absent; the public input type contains no raw-point field.
- Gate: Quick API (`docker compose run --rm api npm run test:unit`).
- Gate result: 26/26 API unit tests passed across four files; API TypeScript/ESLint check passed.
- Sufficiency evidence: complete generator/content and every available fact → `apps/api/test/unit/trip-summary-generator.test.ts:23-27` — exact object equality; partial exact content and omissions → lines 42-43 — exact string plus negative regex; zero-distance/sparse exact text → lines 47-60 — exact equality without speed/altitude invention. The generator input at lines 9-21 contains calculated facts only, and its public interface exposes no raw points.
- Necessity evidence: lines 23-27 map to T10 complete summary/TRIP-08 AC1; lines 42-43 map to unavailable-label/speed/altitude omission; lines 47-60 map to TRIP-08 sparse/zero-distance AC3. No assertion is outside T10/TRIP-08.
- Adequacy verdict: sufficient, non-shallow, necessary and matrix-conformant; exact full payload/text outcomes are asserted and no project-local guideline exists.

## T11 — Implement the PostgreSQL trip repository

- Assumptions: history contains finalized trips only; cursors encode `(startedAt,id)` as Base64URL; transactions reuse one PostgreSQL client; duplicate-point comparison distinguishes identical retries from divergent payloads.
- Files: `apps/api/src/application/trips/trip-repository.ts`, `apps/api/src/infrastructure/repositories/postgres-trip-repository.ts`, `apps/api/src/infrastructure/database/pool.ts`, `apps/api/test/integration/trip-repository.test.ts`, task/spec metadata, this execution log.
- Success: real PostGIS tests prove active constraint propagation, chronological points, identical retry deduplication, divergent duplicate detection, rollback, paginated history and complete spatial detail mapping.
- Gate: Full API (`docker compose run --rm api npm run test:all`).
- Gate result: full API gate passed: 26/26 unit tests and 16/16 PostGIS-backed integration tests; TypeScript/ESLint check passed. Integration files run serially because they intentionally share one mutable test database.
- Sufficiency evidence: active constraint/state → `apps/api/test/integration/trip-repository.test.ts:34-41`; insert/dedup/order full result values → lines 52-66; divergent duplicate/no mutation → lines 73-74; transactional rollback/no active row → lines 78-88; newest-first pagination → lines 118-121; complete spatial/metrics/stops/summary mapping → lines 122-129.
- Necessity evidence: lines 34-41 map to database constraints; lines 52-74 map to ordered points and retry semantics; lines 78-88 map to rollback; lines 118-129 map to T11 pagination/detail mapping. All tests exercise repository requirements in TRIP-02/07/10/14 and no framework behavior.
- Adequacy verdict: sufficient, non-shallow, necessary and integration-real; state/output values are asserted rather than calls, and no project-local guideline exists.

## T12 — Add start and active-trip operations

- Assumptions: the backend binds all MVP routes to the fixed demo user; invalid initial-location payloads use `400 LOCATION_INVALID`; the partial unique-index conflict maps to `409 TRIP_STATE_CONFLICT`; active returns a complete persisted snapshot or empty `204`.
- Files: `apps/api/src/application/trips/start-trip.ts`, `apps/api/src/presentation/http/trip-routes.ts`, `apps/api/src/presentation/http/app.ts`, `apps/api/test/integration/trip-routes.test.ts`, task/spec metadata, this execution log.
- Success: start persists trip plus first point atomically, duplicate/concurrent start is `409`, invalid input is `400` without mutation, and active returns exact `200`/`204` semantics.
- Gate: Full API (`docker compose run --rm api npm run test:all`).
- Gate result: full API gate passed: 26/26 unit and 20/20 PostGIS-backed integration tests; TypeScript/ESLint check passed. A concurrent external gate briefly contended on the shared test DB; isolated rerun passed unchanged after suite cleanup was made explicit.
- Sufficiency evidence: start status/exact point/database row → `apps/api/test/integration/trip-routes.test.ts:32-37`; duplicate start `409`, code/request ID and one active row → lines 42-50; invalid coordinate `400`, stable code and zero rows → lines 57-61; active absent/present exact statuses and persisted point → lines 65-69.
- Necessity evidence: lines 32-37 map to TRIP-01 AC1/atomic first point; lines 42-50 map to concurrent-start edge case; lines 57-61 map to invalid-location AC/edge case; lines 65-69 map to T12 active-query done-when. No assertion exceeds T12/TRIP-01/07.
- Adequacy verdict: sufficient, non-shallow, necessary and integration-real; HTTP status, payload values and database state are jointly asserted, with no project-local guideline.

## T13 — Add idempotent location ingestion

- Assumptions: identical retries appear as accepted but create no row; divergent duplicates and new non-monotonic timestamps return `409` before writes; plausible new points persist while speed outliers are returned as rejected in a successful response; structural invalidity is `400`, and batches over 100 are `413`.
- Files: `apps/api/src/application/trips/record-locations.ts`, `apps/api/src/presentation/http/trip-routes.ts`, `apps/api/test/integration/record-locations-routes.test.ts`, task/spec metadata, this execution log.
- Success: exact accepted/rejected IDs and metric snapshot values, replay no-op, and divergent/out-of-order/inactive/missing/oversized responses with unchanged row counts.
- Gate: Full API (`docker compose run --rm api npm run test:all`).
- Gate result: full API gate passed with 26/26 unit and 26/26 PostGIS-backed integration tests; API TypeScript/ESLint check passed.
- Sufficiency evidence: accepted/rejected IDs, active state, exact duration/distance and two persisted rows → `apps/api/test/integration/record-locations-routes.test.ts:40-56`; identical retry accepted without a third row → lines 59-65; divergent duplicate and out-of-order point both `409 TRIP_STATE_CONFLICT` without mutation → lines 68-75; finished/missing trips stable conflicts → lines 78-85; oversized/invalid batches exact `413`/`400` codes with unchanged row count → lines 88-97.
- Necessity evidence: lines 40-56 map to TRIP-02/04 accepted snapshot; lines 59-75 map to idempotency/ordering edge cases; lines 78-97 map to state, size and coordinate errors. Every assertion belongs to T13 and checks returned/persisted values, not call counts.
- Adequacy verdict: sufficient, non-shallow, necessary and integration-real; test typing was strengthened by parsing the response before asserting distance, without weakening the spec-defined tolerance.

## T14 — Add transactional trip finalization

- Assumptions: finalization uses the last persisted real GPS point for `finishedAt` and end location; stop defaults are 180 seconds, 35 metres and 1.5 m/s; a missing trip maps to the globally specified stable `409 TRIP_STATE_CONFLICT` while a finished trip returns its existing result.
- Files: `apps/api/src/application/trips/finish-trip.ts`, `apps/api/src/presentation/http/trip-routes.ts`, `apps/api/test/integration/finish-trip-routes.test.ts`, task/spec metadata and this execution log.
- Success: exact fixture metrics, stop, final position and summary persist transactionally; retry is identical; forced persistence failure rolls back; a sparse trip is factual and zeroed; missing trip is a stable conflict.
- Gate: Full API against PostGIS (`TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npm run test:all -w @trip/api`) plus API strict check.
- Gate result: API check passed; 26/26 unit and 31/31 PostGIS-backed integration tests passed, including all 5 finalization cases.
- Sufficiency evidence: finished state/timestamp and every exact metric → `apps/api/test/integration/finish-trip-routes.test.ts:50-60`; exact stop payload → lines 61-63; exact factual summary and persisted end coordinates → lines 64-68; identical retry and one summary/no duplicate stops → lines 75-78; rollback leaves `ACTIVE` and no summary → lines 89-91; sparse exact zero metrics/omitted facts → lines 101-105; missing stable conflict/request ID → lines 111-114.
- Necessity evidence: lines 50-68 map to TRIP-05/06/07/08 happy-path persistence; lines 75-78 map to finalization idempotency; lines 89-91 map to transactional rollback; lines 101-105 map to the insufficient-segment edge case; lines 111-114 map to the no-active-trip conflict. All assertions are task/spec anchored and inspect returned or persisted values.
- Adequacy verdict: sufficient, non-shallow, necessary and integration-real; every payload field named by T14 is asserted by value, no tests were skipped/weakened, and no project-local testing guideline exists.

## T15 — Add trip history and detail endpoints

- Assumptions: history exposes finalized trips only; the opaque cursor is Base64URL JSON containing a valid ISO timestamp and UUID; malformed cursors map to `400 VALIDATION_ERROR`; detail reads the persisted result without recalculation.
- Files: `apps/api/src/application/trips/read-trips.ts`, `apps/api/src/presentation/http/trip-routes.ts`, `apps/api/test/integration/read-trips-routes.test.ts`, task/spec metadata and this execution log.
- Success: history is newest-first and cursor-paginated with exact card fields; empty history is exact; detail returns complete ordered point/stop/summary sources; missing detail is `404`; invalid cursor is `400`.
- Gate: phase Build plus full PostGIS regression. `POSTGRES_PASSWORD=local-test docker compose build`, API/web strict checks, and `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npm run test:all -w @trip/api` passed. The generated `docker compose run ... npm run check` command is incompatible with the intentionally minimal runtime image (no `/workspace/package.json`), so the identical API/web source checks ran from the workspace; this is an orchestration-only `SPEC_DEVIATION`, not a product behavior deviation.
- Gate result: all Docker images built; API and web TypeScript/ESLint checks passed; 26/26 unit and 35/35 PostGIS-backed integration tests passed across 11 files.
- Sufficiency evidence: newest-first first page, every card field and non-null cursor → `apps/api/test/integration/read-trips-routes.test.ts:52-59`; second-page values and terminal cursor → lines 62-67; exact empty page → lines 72-73; complete detail identity/destination/timestamps/metrics/summary → lines 80-94; chronological point values and complete nullable GPS fields → lines 95-107; exact stop timeline source → lines 108-110; missing stable `404 TRIP_NOT_FOUND` and invalid-cursor `400 VALIDATION_ERROR` → lines 116-120.
- Necessity evidence: lines 52-67 map to TRIP-10 ordering/pagination/card fields; lines 72-73 map to the history empty state source; lines 80-110 map to TRIP-09 complete persisted detail/map/timeline sources; lines 116-120 map to T15's documented error paths. Every assertion is route-output or persisted-source behavior required by T15.
- Adequacy verdict: sufficient, non-shallow, necessary and integration-real; field values are asserted rather than call counts, every route has happy/empty/edge/error coverage, no tests were skipped/weakened, and no project-local testing guideline exists.
