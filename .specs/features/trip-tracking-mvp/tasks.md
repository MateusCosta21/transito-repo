# MVP de Registro de Viagens — Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user — do not proceed without it.**

**Design**: `.specs/features/trip-tracking-mvp/design.md`
**Status**: In Progress — task matrix, tools and sequential delegation approved on 2026-08-10

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec — confirm before Execute. Guidelines found: none — strong defaults applied; the repository began empty.

| Code Layer                           | Required Test Type | Coverage Expectation                                                                             | Location Pattern                         | Run Command                                    |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------- | ---------------------------------------------- |
| Domain metrics/stops/summary         | unit               | All branches; 1:1 to TRIP-05/06/08 and every domain edge case                                    | `apps/api/test/unit/**/*.test.ts`        | `npm run test:unit -w @trip/api`               |
| Application services/controllers     | integration        | Every route: happy path, validation, state conflict, idempotency and dependency error            | `apps/api/test/integration/**/*.test.ts` | `npm run test:integration -w @trip/api`        |
| PostgreSQL repository/migrations     | integration        | Key insert/read/lock/query/index paths and constraint failures against PostGIS                   | `apps/api/test/integration/**/*.test.ts` | `npm run test:integration -w @trip/api`        |
| React components/hooks/providers     | unit/component     | User-visible states, permission/network errors and payload values                                | `apps/web/src/**/*.test.ts?(x)`          | `npm run test:unit -w @trip/web`               |
| Full mobile flow                     | e2e                | Start → GPS points → active metrics → finish → history/detail, plus denied GPS and offline retry | `tests/browser/**/*.spec.ts`             | `docker compose run --rm e2e npm run test:e2e` |
| Config/schema/entity/CSS/Docker/docs | none               | Build/schema/health/manual inspection gate only                                                  | —                                        | build gate only                                |

## Gate Check Commands

> Generated for the approved Docker-only workflow — confirm before Execute.

| Gate Level   | When to Use                 | Command                                                                                      |
| ------------ | --------------------------- | -------------------------------------------------------------------------------------------- |
| Quick API    | Domain or API unit work     | `npm run test:unit -w @trip/api`                                                             |
| Quick Web    | React/provider unit work    | `npm run test:unit -w @trip/web`                                                             |
| Full API     | Repository/routes           | `TEST_DATABASE_URL=<dedicated-postgis-url> npm run test:all -w @trip/api`                    |
| Full Browser | User-facing integrated flow | `docker compose run --rm e2e npm run test:e2e`                                               |
| Build        | Phase completion/config     | `docker compose build`; then `npm run check -w @trip/api`; then `npm run check -w @trip/web` |

## Execution Plan

### Phase 1: Foundation

```text
T1 → T2 → T3 → T4 → T5 → T6 → T7
```

### Phase 2: Trip backend

```text
T7 → T8 → T9 → T10 → T11 → T12 → T13 → T14 → T15
```

### Phase 3: Mobile-first web

```text
T15 → T16 → T17 → T18 → T19 → T20 → T21 → T22
```

### Phase 4: Native readiness and handoff

```text
T22 → T23 → T24 → T25
```

## Task Breakdown

### T1: Configure the monorepo and quality baseline

**Status**: Complete (`build(workspace): configure monorepo quality baseline`)

**What**: Create npm workspaces, strict shared TypeScript config, ESLint, Prettier, `.gitignore`, `.dockerignore` and `.env.example`.
**Where**: root configuration files
**Depends on**: None
**Reuses**: approved design
**Requirement**: TRIP-12, TRIP-14
**Tools**: local filesystem; skills `tlc-spec-driven`
**Done when**: workspace scripts are deterministic; secrets/builds/modules are ignored; env names and units are documented; config parses successfully.
**Tests**: none (configuration layer)
**Gate**: Build (configuration syntax until images exist)
**Commit**: `build(workspace): configure monorepo quality baseline`

### T2: Define shared API contracts and runtime schemas

**Status**: Complete (`feat(shared): add validated trip contracts`)

**What**: Add trip/location DTOs, units, enums, pagination and Zod request/response schemas without `any`.
**Where**: `packages/shared/src/`
**Depends on**: T1
**Reuses**: spec fields/error envelope
**Requirement**: TRIP-01, TRIP-02, TRIP-14
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: schemas reject coordinate/timestamp/batch bounds and export inferred strict types; package typecheck passes.
**Tests**: unit, covering valid payload and each listed invalid boundary
**Gate**: Quick API
**Commit**: `feat(shared): add validated trip contracts`

### T3: Create the PostGIS schema and migrations

**Status**: Complete (`feat(database): add PostGIS trip schema`)

**What**: Add extension, tables, constraints, indexes and demo-user seed migration plus a migration runner.
**Where**: `infra/database/migrations/`, `apps/api/src/infrastructure/database/migrate.ts`
**Depends on**: T2
**Reuses**: database model in design
**Requirement**: TRIP-02, TRIP-05, TRIP-06, TRIP-12
**Tools**: local filesystem, Docker; skill `tlc-spec-driven`
**Done when**: clean database migrates once/repeatedly; geography columns and unique active-trip/idempotency constraints exist.
**Tests**: integration for migration repeatability and database constraints
**Gate**: Full API
**Commit**: `feat(database): add PostGIS trip schema`

### T4: Build the Docker Compose environment

**Status**: Complete (`build(docker): add healthy non-root application stack`)

**What**: Add non-root multi-stage API/web images, PostGIS/e2e services, healthchecks, migration job and verified host ports.
**Where**: `docker-compose.yml`, `apps/*/Dockerfile`, web server config
**Depends on**: T3
**Reuses**: T1 env contract and AD-004
**Requirement**: TRIP-12
**Tools**: Docker/local filesystem; skill `tlc-spec-driven`
**Done when**: images build; configured users are non-root; db/API/web healthchecks pass on `5432/3000/4310`; only database has persistent volume.
**Tests**: none (infrastructure)
**Gate**: Build
**Commit**: `build(docker): add healthy non-root application stack`

### T5: Bootstrap the Fastify API

**Status**: Complete (`feat(api): bootstrap secure Fastify runtime`)

**What**: Create config validation, Pino redaction, CORS/helmet/rate-limit, error envelope and live/ready health routes.
**Where**: `apps/api/src/`
**Depends on**: T4
**Reuses**: shared error contracts and database pool
**Requirement**: TRIP-12, TRIP-14
**Tools**: local filesystem, Docker; skill `tlc-spec-driven`
**Done when**: invalid env fails fast; health semantics match spec; validation errors expose stable codes/request IDs and logs redact secrets.
**Tests**: integration for health success/failure, validation envelope and rate limiting
**Gate**: Full API
**Commit**: `feat(api): bootstrap secure Fastify runtime`

### T6: Bootstrap the React app and road-journal design system

**Status**: Complete (`feat(web): add mobile road-journal application shell`)

**What**: Create Vite/React shell, routes, semantic tokens, typography, safe areas, accessible navigation and responsive layout primitives.
**Where**: `apps/web/src/app/`, `apps/web/src/styles/`, entry files
**Depends on**: T5
**Reuses**: shared contracts and visual direction
**Requirement**: TRIP-04, TRIP-10, TRIP-15
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: all main routes render; 320px and desktop layouts remain usable; theme tokens, focus, reduced motion and 44px targets are present.
**Tests**: component tests for routing/navigation and accessibility-visible states
**Gate**: Build
**Commit**: `feat(web): add mobile road-journal application shell`

### T7: Implement platform location providers

**Status**: Complete (`feat(location): add web and Capacitor providers`)

**What**: Add `LocationProvider`, `WebLocationProvider`, `CapacitorLocationProvider`, platform selector and typed errors.
**Where**: `apps/web/src/infrastructure/location/`
**Depends on**: T6
**Reuses**: shared `LocationSample`
**Requirement**: TRIP-01, TRIP-13
**Tools**: local filesystem; skills `tlc-spec-driven`
**Done when**: web uses foreground watch and cleans it up; native selects Capacitor; denial/unavailable/timeout map to stable errors; no web background simulation exists.
**Tests**: unit for selection, sample mapping, watch cleanup and all errors
**Gate**: Build
**Commit**: `feat(location): add web and Capacitor providers`

### T8: Implement GPS filtering and trip metrics

**Status**: Complete (`feat(trips): calculate GPS-derived metrics`)

**What**: Add pure validation/filtering, Haversine distance and duration/speed calculation.
**Where**: `apps/api/src/domain/trips/trip-metrics.ts`
**Depends on**: T7
**Reuses**: shared units/config
**Requirement**: TRIP-06
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: exact fixture outcomes cover empty/single/moving/missing-speed/outlier/low-accuracy paths and all values are finite/non-negative.
**Tests**: unit, all branches and domain edge cases
**Gate**: Quick API
**Commit**: `feat(trips): calculate GPS-derived metrics`

### T9: Implement radius-duration stop detection

**Status**: Complete (`feat(trips): detect configurable trip stops`)

**What**: Add `StopDetector` and configurable `RadiusDurationStopDetector`.
**Where**: `apps/api/src/domain/trips/stop-detector.ts`
**Depends on**: T8
**Reuses**: domain distance function
**Requirement**: TRIP-05
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: fixtures prove 40 seconds is not a stop, 3 minutes is, radius/speed break candidates, multiple stops are ordered and center/durations match expected values.
**Tests**: unit, all branches and listed edge cases
**Gate**: Quick API
**Commit**: `feat(trips): detect configurable trip stops`

### T10: Implement deterministic summary generation

**Status**: Complete (`feat(trips): generate factual trip summaries`)

**What**: Add `TripSummaryGenerator` contract and localized deterministic implementation.
**Where**: `apps/api/src/application/trips/trip-summary-generator.ts`
**Depends on**: T9
**Reuses**: calculated result types
**Requirement**: TRIP-08
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: summary includes each available fact, omits unavailable labels/speeds/altitude and never accepts raw uncalculated points.
**Tests**: unit for complete, partial and zero-distance summaries
**Gate**: Quick API
**Commit**: `feat(trips): generate factual trip summaries`

### T11: Implement the PostgreSQL trip repository

**Status**: Complete (`feat(trips): persist trips in PostGIS`)

**What**: Implement parameterized create/read/insert/lock/finalize/list operations and spatial row mapping.
**Where**: `apps/api/src/application/trips/trip-repository.ts`, `apps/api/src/infrastructure/repositories/postgres-trip-repository.ts`
**Depends on**: T10
**Reuses**: pool and migrations
**Requirement**: TRIP-02, TRIP-07, TRIP-10, TRIP-14
**Tools**: local filesystem, Docker/PostGIS; skill `tlc-spec-driven`
**Done when**: tests prove constraints, ordered points, retry deduplication, transaction rollback, paginated history and detail mapping.
**Tests**: integration against PostGIS, key paths and errors
**Gate**: Full API
**Commit**: `feat(trips): persist trips in PostGIS`

### T12: Add start and active-trip operations

**Status**: Complete (`feat(api): add trip start and active routes`)

**What**: Implement start transaction and active-trip query through service/controller/routes.
**Where**: `apps/api/src/application/trips/start-trip.ts`, corresponding HTTP trip routes
**Depends on**: T11
**Reuses**: shared schemas/repository/error envelope
**Requirement**: TRIP-01, TRIP-07
**Tools**: local filesystem, Docker; skill `tlc-spec-driven`
**Done when**: start atomically saves first real point; second/concurrent start yields `409`; invalid/denied-equivalent payload yields `400`; active returns `200` or `204` exactly.
**Tests**: integration for every route happy/edge/error path
**Gate**: Full API
**Commit**: `feat(api): add trip start and active routes`

### T13: Add idempotent location ingestion

**Status**: Complete (`feat(api): ingest trip locations idempotently`)

**What**: Implement ordered batch ingestion with validation, deduplication and snapshot response.
**Where**: `apps/api/src/application/trips/record-locations.ts`, corresponding route
**Depends on**: T12
**Reuses**: repository/shared schemas/metrics
**Requirement**: TRIP-02, TRIP-03, TRIP-04
**Tools**: local filesystem, Docker; skill `tlc-spec-driven`
**Done when**: accepted/rejected IDs and snapshot values are asserted; replay is no-op success; divergent duplicate/out-of-order/inactive/oversized cases return specified status without mutation.
**Tests**: integration for happy, edge and every documented error path
**Gate**: Full API
**Commit**: `feat(api): ingest trip locations idempotently`

### T14: Add transactional trip finalization

**Status**: Complete (`feat(api): finalize trips transactionally`)

**What**: Implement locked/idempotent finish operation calculating metrics/stops/summary and persisting one final result.
**Where**: `apps/api/src/application/trips/finish-trip.ts`, corresponding route
**Depends on**: T13
**Reuses**: T8–T11
**Requirement**: TRIP-05, TRIP-06, TRIP-07, TRIP-08
**Tools**: local filesystem, Docker; skill `tlc-spec-driven`
**Done when**: exact fixture metrics persist; repeat returns identical result; rollback leaves ACTIVE on failure; inactive/missing trip errors are stable.
**Tests**: integration for happy, idempotent, rollback, sparse and conflict cases
**Gate**: Full API
**Commit**: `feat(api): finalize trips transactionally`

### T15: Add trip history and detail endpoints

**Status**: Complete (`feat(api): expose trip history and details`)

**What**: Implement paginated list and complete detail controllers/routes.
**Where**: `apps/api/src/application/trips/read-trips.ts`, corresponding routes
**Depends on**: T14
**Reuses**: repository/shared response schemas
**Requirement**: TRIP-09, TRIP-10
**Tools**: local filesystem, Docker; skill `tlc-spec-driven`
**Done when**: history ordering/pagination/card fields and detail points/stops/summary/timeline source values are asserted; missing ID is `404`; invalid cursor is `400`.
**Tests**: integration for every route happy/empty/edge/error path
**Gate**: Build
**Commit**: `feat(api): expose trip history and details`

### T16: Implement the typed web API client

**Status**: Complete (`feat(web): add typed trip API client`)

**What**: Add fetch wrapper, shared-schema parsing, stable errors and TanStack Query hooks for every trip operation.
**Where**: `apps/web/src/infrastructure/api/`, `apps/web/src/features/trips/queries.ts`
**Depends on**: T15
**Reuses**: `@trip/shared`
**Requirement**: TRIP-01, TRIP-04, TRIP-07, TRIP-10, TRIP-14
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: payload values, response parsing, `204`, abort and error envelope handling are asserted; cache invalidation matches mutations.
**Tests**: unit with HTTP boundary mocks
**Gate**: Quick Web
**Commit**: `feat(web): add typed trip API client`

### T17: Implement the durable point queue

**Status**: Complete (`feat(web): queue GPS points for reliable sync`)

**What**: Add IndexedDB-backed ordered queue, batching, retry policy and acknowledgement handling.
**Where**: `apps/web/src/features/trips/local-point-queue.ts`
**Depends on**: T16
**Reuses**: `clientPointId` and ingestion client
**Requirement**: TRIP-02, TRIP-03
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: offline points survive re-instantiation; flush preserves order, removes only acknowledged IDs, does not duplicate on retry and pauses on state conflict.
**Tests**: unit for success, offline, partial ack, retry and conflict
**Gate**: Quick Web
**Commit**: `feat(web): queue GPS points for reliable sync`

### T18: Build Home and start-trip flow

**Status**: Complete (`feat(web): add home and trip start flow`)

**What**: Implement greeting, last trip, destination input, start permission/loading/error states and Waze destination model.
**Where**: `apps/web/src/pages/HomePage.tsx`, `StartTripPage.tsx`, supporting styles/components
**Depends on**: T17
**Reuses**: app shell/design primitives
**Requirement**: TRIP-01, TRIP-10, TRIP-11
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: start CTA obtains real initial sample before API call; denial creates no trip; the user informs a destination name/address without manual coordinates; active trip redirects clearly.
**Tests**: component tests for happy/loading/denied/network/active states with exact payload assertions
**Gate**: Quick Web
**Commit**: `feat(web): add home and trip start flow`

### T19: Build the active trip experience and live map

**Status**: Complete (`feat(web): show active trip and real GPS path`)

**What**: Implement tracking lifecycle, metric display, real-point Leaflet polyline, connectivity/background notice and finish action.
**Where**: `apps/web/src/pages/ActiveTripPage.tsx`, `apps/web/src/components/TripMap.tsx`
**Depends on**: T18
**Reuses**: provider, queue and query hooks
**Requirement**: TRIP-03, TRIP-04, TRIP-13
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: UI values update from accepted snapshots; map uses only accepted coordinates; watch stops on finish/unmount; offline/pending/map-failure/web-background states are accessible.
**Tests**: component tests for lifecycle, values, cleanup and every visible failure state
**Gate**: Quick Web
**Commit**: `feat(web): show active trip and real GPS path`

### T20: Build trip history

**Status**: Complete (`feat(web): add trip history experience`)

**What**: Implement ordered trip list cards, pagination/refresh and teaching empty/error states.
**Where**: `apps/web/src/pages/TripsPage.tsx`
**Depends on**: T19
**Reuses**: design primitives and formatting utilities
**Requirement**: TRIP-10
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: card fields/order/navigation are asserted; empty state starts a trip; retry recovers errors; touch/focus behavior is usable.
**Tests**: component tests for populated/empty/loading/error/pagination states
**Gate**: Quick Web
**Commit**: `feat(web): add trip history experience`

### T21: Build trip summary, map and timeline

**Status**: Complete (`feat(web): add trip summary and timeline`)

**What**: Implement persisted trip detail with metrics, factual summary, map markers and chronological stop/resume timeline.
**Where**: `apps/web/src/pages/TripDetailPage.tsx`, timeline component
**Depends on**: T20
**Reuses**: `TripMap` and API hooks
**Requirement**: TRIP-08, TRIP-09
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: complete/partial metric values and marker/timeline ordering match response; unavailable facts are omitted; map failure leaves textual detail usable.
**Tests**: component tests for complete, partial, loading, missing and map-failure states
**Gate**: Quick Web
**Commit**: `feat(web): add trip summary and timeline`

### T22: Add settings, theme and Waze integration

**Status**: Complete (`feat(web): add settings theme and Waze navigation`)

**What**: Add persisted light/dark/system theme, tracking/privacy explanation and encoded Waze deep-link helper/action.
**Where**: `apps/web/src/pages/SettingsPage.tsx`, theme provider, Waze helper
**Depends on**: T21
**Reuses**: semantic tokens and destination data
**Requirement**: TRIP-11, TRIP-15
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: theme persists and respects system; settings expose configured tracking values/limitations; Waze URL contains encoded `q` for a textual destination or `ll` only for coordinate-only compatibility, plus `navigate=yes` and `utm_source`; opening it never changes trip state.
**Tests**: unit/component for all theme modes, persistence and exact Waze URL/preserved trip state
**Gate**: Build
**Commit**: `feat(web): add settings theme and Waze navigation`

### T23: Configure Capacitor and Android scaffold

**Status**: Complete (`build(android): add Capacitor application scaffold`)

**What**: Add Capacitor config/scripts, Android platform scaffold and documented network/permission boundaries without background simulation.
**Where**: `apps/web/capacitor.config.ts`, `apps/web/android/`, package scripts
**Depends on**: T22
**Reuses**: Vite build and location provider
**Requirement**: TRIP-13
**Tools**: Docker/local filesystem; skill `tlc-spec-driven`
**Done when**: `webDir` matches Vite output; sync succeeds; Android manifest has foreground location only; background requirements are documented as future work.
**Tests**: none (native/config layer)
**Gate**: Build
**Commit**: `build(android): add Capacitor application scaffold`

### T24: Add browser acceptance tests

**Status**: Complete (`test(trips): cover mobile trip lifecycle`)

**What**: Add Playwright mobile-flow tests with geolocation/network controls and persisted API assertions.
**Where**: `tests/browser/`
**Depends on**: T23
**Reuses**: full Compose stack and spec fixtures
**Requirement**: TRIP-01 through TRIP-15
**Tools**: Docker/Playwright; skill `tlc-spec-driven`
**Done when**: tests cover start→points→active→finish→history/detail, GPS denied, offline queue retry, Waze link and dark-mode persistence with exact expected outcomes.
**Tests**: e2e
**Gate**: Full Browser
**Commit**: `test(trips): cover mobile trip lifecycle`

### T25: Document operation and architecture

**Status**: Complete (`docs(project): document trip MVP operation`)

**What**: Complete README with prerequisites, verified ports/reasons, env, Compose, migrations, tests, API, architecture, GPS/stop formulas, security and Android-background roadmap.
**Where**: `README.md`
**Depends on**: T24
**Reuses**: actual commands and verified evidence only
**Requirement**: TRIP-12, TRIP-13, TRIP-14
**Tools**: local filesystem; skill `tlc-spec-driven`
**Done when**: a clean operator can run and verify the stack using only documented Docker commands; limitations and no-secret policy are explicit.
**Tests**: none (documentation)
**Gate**: Build
**Commit**: `docs(project): document trip MVP operation`

### T26: Allow trip start while waiting for precise GPS

**Status**: Complete (`fix(trips): start while waiting for precise GPS`)

**What**: Accept a valid coarse initial reading to create the active session without persisting it as a route point, discard coarse watch readings locally and explain the waiting state.
**Where**: shared start contract, API start service/repository, start and active React pages
**Depends on**: T25
**Reuses**: `GPS_MAX_ACCURACY_METERS`, accepted-point snapshots and `LocationProvider`
**Requirement**: TRIP-01, TRIP-04
**Tools**: local filesystem; skills `tlc-spec-driven`, `frontend-design`
**Done when**: accuracy above 50 m returns `201 ACTIVE` with zero accepted points and zero `trip_locations`; precise initial behavior is unchanged; the start page navigates instead of blocking; the active page announces that it is waiting and never queues coarse watch samples.
**Tests**: shared contract, PostGIS route integration and React component tests
**Gate**: Full Browser
**Commit**: `fix(trips): start while waiting for precise GPS`

### T27: Deploy an isolated HTTPS VPS stack

**Status**: Complete (`build(deploy): add isolated HTTPS VPS stack`, `fix(deploy): expose API health through TLS proxy`)

**What**: Add and deploy a production Compose topology with internal PostGIS/API/web, one-shot migrations and a Caddy TLS endpoint that coexists with the VPS legacy port-80 stack.
**Where**: `docker-compose.production.yml`, `infra/proxy/Caddyfile`, VPS `/opt/diario-de-estrada`, operator documentation
**Depends on**: T26
**Reuses**: existing Dockerfiles, healthchecks, migrations and web `/api/` proxy
**Requirement**: TRIP-12, TRIP-13, TRIP-14
**Tools**: Docker/SSH; skill `tlc-spec-driven`
**Done when**: production config validates; secrets are generated outside Git with mode 600; database/API/web expose no host ports; HTTPS live/ready/web checks pass through the public domain; the legacy VPS service remains healthy on port 80.
**Tests**: Compose config/build, migration repeatability, container inspection and public HTTP/HTTPS probes
**Gate**: Build + deployed smoke
**Commit**: `build(deploy): add isolated HTTPS VPS stack`

### T28: Suppress stationary GPS metric noise

**Status**: Complete (`fix(metrics): suppress stationary GPS noise`)

**What**: Require displacement beyond the combined GPS uncertainty before accumulating distance or reported/derived speed.
**Where**: trip metric domain and unit fixtures
**Depends on**: T27
**Requirement**: TRIP-06
**Done when**: stationary points with valid accuracy and a false 1.19 m/s sensor speed produce exactly zero distance, average speed and maximum speed; real 111.195 m movement remains unchanged.
**Tests**: domain metric unit tests
**Gate**: Quick API plus strict API check/build
**Commit**: `fix(metrics): suppress stationary GPS noise`

### T29: Launch Waze directly from Android

**Status**: Complete (`perf(navigation): launch Waze directly on Android`)

**What**: Use the native Android app launcher with the `waze://` scheme and retain the official universal URL when Waze is unavailable or the app runs on web.
**Where**: Waze helper/tests, Android manifest and Capacitor dependency
**Depends on**: T28
**Requirement**: TRIP-11
**Done when**: installed Waze receives the exact encoded app URL without a browser hop; missing Waze receives the exact HTTPS fallback; opening navigation does not mutate trip state.
**Tests**: Waze unit tests and Android manifest inspection
**Gate**: Quick Web plus strict check/build and audit
**Commit**: `perf(navigation): launch Waze directly on Android`

### T30: Track Android trips in the background

**Status**: Complete (`feat(tracking): capture Android location in background`)

**What**: Select a native foreground-service location provider in the APK, display its persistent notification and route fetch through native HTTP while backgrounded.
**Where**: location provider/selection/tests, Capacitor config, Android resources and native sync
**Depends on**: T29
**Requirement**: TRIP-03, TRIP-13
**Done when**: native callbacks map every persisted sample field; the notification is configured; stop is idempotent; web remains foreground-only; Capacitor sync discovers the background plugin.
**Tests**: provider unit tests, strict build and Capacitor sync inspection
**Gate**: Build
**Commit**: `feat(tracking): capture Android location in background`

### T31: Start on movement and finish on arrival

**Status**: Complete (`feat(trips): automate native trip lifecycle`)

**What**: Resolve the typed address through Android native geocoding, open Waze while the trip is still prepared, create the active trip only after coherent vehicle movement and finish after a precise low-speed destination point.
**Where**: lifecycle rules/tests, start/active pages, native destination resolver and Android bridge
**Depends on**: T30
**Requirement**: TRIP-01, TRIP-06, TRIP-07, TRIP-11, TRIP-13
**Done when**: 4.3 km/h stationary jitter never starts a trip; coherent movement does; exact resolved coordinates are persisted; Waze opens before API creation; arrival within 60 m at up to 2 m/s finishes after persisting the point; manual finish remains.
**Tests**: lifecycle unit tests, start/active component tests, full web gate and native Android assembly
**Gate**: Full Browser + Android build
**Commit**: `feat(trips): automate native trip lifecycle`

### T32: Require server-accepted arrival before automatic finish

**Status**: Complete (`fix(trips): verify arrival persistence before finishing`)

**What**: Gate automatic finalization on the refreshed active snapshot containing the exact arrival `clientPointId`, so a rejected or unpersisted destination reading cannot end the trip.
**Where**: active-trip page and component tests
**Depends on**: T31
**Requirement**: TRIP-02, TRIP-07
**Done when**: an accepted destination point finishes automatically; a rejected destination point leaves capture and the active trip untouched.
**Tests**: active-trip component tests with accepted and rejected arrival snapshots
**Gate**: Quick Web plus strict check/build
**Commit**: `fix(trips): verify arrival persistence before finishing`

### T33: Serialize native navigation before API trip creation

**Status**: Complete (`fix(trips): await Waze before creating trip`)

**What**: Hold a detected movement behind an explicit navigation-open barrier and stop the preparation watch if Waze launch fails.
**Where**: start-trip page and deferred-navigation component fixture
**Depends on**: T32
**Requirement**: TRIP-01, TRIP-11
**Done when**: movement emitted while the Waze promise is pending cannot call the start API; resolving Waze releases the same movement into exact trip creation.
**Tests**: native start component test with a deferred Waze promise
**Gate**: Quick Web plus strict check/build
**Commit**: `fix(trips): await Waze before creating trip`

### T34: Discriminate the native navigation barrier

**Status**: Complete (`test(trips): prove pending Waze blocks trip start`)

**What**: Drain the movement callback's asynchronous continuation while the Waze promise remains pending before asserting that the start API was not called.
**Where**: native start component test
**Depends on**: T33
**Requirement**: TRIP-01, TRIP-11
**Done when**: removing the navigation barrier makes the deferred-Waze test fail at the negative start assertion; the real implementation passes and starts after release.
**Tests**: native start component test plus scratch barrier-removal mutation
**Gate**: Quick Web
**Commit**: `test(trips): prove pending Waze blocks trip start`

### T35: Persist and notify before the Android Waze handoff

**Status**: Complete (`fix(android): preserve trip across Waze handoff`)

**What**: Explicitly request Android notification permission, persist the resolved destination and active trip, start the foreground GPS watch, and only then launch Waze.
**Where**: native permission plugin, background provider, start/active pages and component/provider tests
**Depends on**: T34
**Requirement**: TRIP-01, TRIP-03, TRIP-11, TRIP-13
**Done when**: denial prevents an untracked handoff with actionable copy; grant creates the exact trip before leaving; the active page starts its watch before opening Waze; returning cannot show an empty start form for that persisted trip.
**Tests**: provider permission conjunction and start/active component ordering tests
**Gate**: Quick Web plus strict check/build and native Android assembly
**Commit**: `fix(android): preserve trip across Waze handoff`

### T36: Finalize through Capacitor native HTTP

**Status**: Complete (`fix(android): send JSON body when finishing trips`)

**What**: Send an explicit empty JSON object on finish so CapacitorHttp does not synthesize an unsupported media type for an empty POST.
**Where**: API client/test and Android version metadata
**Depends on**: T35
**Requirement**: TRIP-07, TRIP-13
**Done when**: finish sends POST with exact `{}` body and JSON headers; the production trip with 477 points finishes without loss; active returns 204 afterward.
**Tests**: client request-shape unit test and production smoke
**Gate**: Quick Web plus strict check/build and native Android assembly
**Commit**: `fix(android): send JSON body when finishing trips`

### T37: Decouple manual finish from Android GPS shutdown

**Status**: Complete (`fix(android): finalize without waiting for GPS shutdown`)

**What**: Make foreground-service shutdown best-effort so a rejected or stalled native stop cannot prevent the manual or automatic finish request.
**Where**: active-trip page/test and Android version metadata
**Depends on**: T36
**Requirement**: TRIP-07, TRIP-13
**Done when**: tapping Finish calls the API and opens the persisted detail even while the native stop promise remains unresolved; the Android release advances to 1.3/code 4.
**Tests**: active-page component test with a deliberately unresolved native stop
**Gate**: Quick Web plus strict check/build and native Android assembly
**Commit**: `fix(android): finalize without waiting for GPS shutdown`

### T38: Upload Android GPS points outside the WebView

**Status**: Complete (`fix(android): upload background points natively`)

**What**: Observe the foreground GPS service broadcast in native Android code, durably queue each point and upload it over HTTPS without depending on JavaScript execution while Waze is foregrounded.
**Where**: native upload plugin, Android registration, background provider, active page and component/provider tests
**Depends on**: T37
**Requirement**: TRIP-03, TRIP-04, TRIP-13
**Done when**: native upload is configured for the exact active trip before the GPS watch and Waze; Java and JavaScript produce the same deterministic point ID; failed requests remain queued for a later GPS retry; Android assembly succeeds.
**Tests**: active-page ordering and deterministic native-point identity tests, plus Android compile/package inspection
**Gate**: Quick Web plus strict check/build and native Android assembly
**Commit**: `fix(android): upload background points natively`

### T39: Stop the WebView from racing the native uploader

**Status**: Complete

**What**: Make the native plugin the only uploader on Android, serialise `recordedAt` identically in Java and JavaScript, drain the local queue instead of stalling on a 409, and refuse to reopen capture on a trip left active for hours.
**Where**: native upload plugin, active-trip page, local point queue, trip lifecycle, API duplicate comparison and their tests
**Depends on**: T38
**Requirement**: TRIP-03, TRIP-04, TRIP-07, TRIP-13
**Done when**: Android neither enqueues nor posts points from JavaScript; Java emits the same `.SSS` UTC timestamp as `toISOString()` without `java.time`, which `minSdk 23` lacks; a 409 discards only what the trip can no longer accept so later points still flush; an active trip silent for over three hours shows why capture stayed off and offers finalisation instead of appending today's route to it.
**Tests**: native-upload/stale-trip page tests, queue drain tests, stale-trip unit tests and a same-instant replay integration test
**Gate**: Quick Web plus strict check/build and the full API suite against PostGIS

**Evidence**: production trip `3c46f7a5-8dbd-412f-bfee-7bf05efef7f5` stayed `ACTIVE` from 2026-08-12T20:17Z with its last point at 2026-08-12T23:57Z, which blocked every later trip because only one trip may be active per user. `read-trips-routes.test.ts` also carried a pre-T31 `maximumSpeedMps` expectation that no gate had rerun against a database.

### T40: Give a trip an exit that always works

**Status**: Complete

**What**: Add `POST /trips/:id/cancel`, which deletes an active trip and its points, and stop a failed automatic finish from disabling the manual one.
**Where**: cancel service/route and repository deletion, API client, active-trip page and styles, plus their tests
**Depends on**: T39
**Requirement**: TRIP-07, TRIP-13
**Done when**: cancelling an active trip removes it with its points, frees the single active slot and rescues a trip too imprecise to ever finish; a finished trip and a missing one are refused; the page asks for confirmation before deleting; a failed automatic finish restores the manual button instead of leaving it disabled; a finish refused for lack of points points the user at cancellation.
**Tests**: cancel route integration tests, client request-shape test, and page tests for confirmation, dismissal, automatic-finish recovery and the pointless-trip message
**Gate**: Quick Web plus strict check/build and the full API suite against PostGIS

**Evidence**: `FinishTripService` rejects a trip with no accepted location, so a trip opened where GPS was too coarse could never be finished; combined with an automatic finish that left `finishing` set after a rejected request, the only two ways out of a trip were both closed.

### T41: Build the APK without a local Android SDK

**Status**: Complete

**What**: Add a containerised Android toolchain and a build script, and a monitor that proves background capture from outside the phone.
**Where**: `infra/android/Dockerfile`, `infra/android/build-apk.sh`, `scripts/watch-active-trip.mjs`, root `package.json` and README
**Depends on**: T40
**Requirement**: TRIP-03, TRIP-13
**Done when**: `./infra/android/build-apk.sh` produces `artifacts/diario-de-estrada-<versionName>-debug.apk` with the HTTPS endpoint compiled in and reports its SHA-256, without installing a JDK or the SDK on the host and without leaving root-owned files; `npm run watch:trip` reports whether accepted points keep arriving while the phone stays untouched.
**Tests**: the build itself is the gate for the toolchain; the monitor was exercised against a local API for every state — first reading, points arriving, stall, finished trip, cancelled trip and an unreachable API
**Gate**: successful `assembleDebug` in the container plus Quick Web and the API suite

**Evidence**: no JDK, Android SDK or Android Studio exists on this host or on the Windows side, so the native change from T39 could not be verified any other way. `BUILD SUCCESSFUL in 4m 1s` produced `artifacts/diario-de-estrada-1.4-debug.apk`, SHA-256 `6a422aa605dad78177ac0115db83ba2ec23ede11151dfc3f49e37e32a6b67d7a`, `versionCode 5` / `versionName 1.4` per `output-metadata.json`. Unpacking it confirms the production HTTPS endpoint, the T39/T40 strings in the bundle, and `yyyy-MM-dd'T'HH:mm:ss.SSS'Z'` in the plugin's dex with no `java.time` reference left in it.

Four failures shaped the toolchain, each only findable by running it: `npx cap` cannot resolve the Capacitor CLI from the workspace root; the CLI's `os.userInfo()` fails with ENOENT for a UID absent from the container's passwd; AGP 8.7.2 wants build-tools 34.0.0 alongside the compile SDK's, and cannot install it into a read-only SDK; and the Capacitor 7 plugins declare a Java 21 toolchain, which JDK 17 cannot satisfy. Running the monitor for real also surfaced three defects in it — negative point ages, a stall warning on the first reading, and a closing summary that lost its count when the trip ended.

### T42: Estimate fuel from the recorded track

**Status**: Complete

**What**: Add a per-user vehicle profile and estimate litres and cost per trip from the recorded distance and duration, frozen onto the trip at finish.
**Where**: `fuel-estimate` domain function, migration 002, vehicle-profile service/routes, repository, finish use case, summary generator, API client, settings and trip detail pages
**Depends on**: T41
**Requirement**: TRIP-08, TRIP-13
**Done when**: each segment is charged as idle, urban or highway by its own speed; the estimate and the price it used are stored on the trip so a later price change cannot rewrite history; a trip finished without a profile reports no estimate rather than zero; the settings form round-trips the four constants; the deterministic summary names the figure an estimate.
**Tests**: domain unit tests per regime and mixed, summary-generator tests, integration tests for profile round-trip, validation, freezing and the price change, plus settings and detail page tests
**Gate**: Quick Web plus strict check/build and the full API suite against PostGIS

**Evidence**: no sensor reports consumption, so every litre comes from measured distance and duration multiplied by user-supplied constants — the text says "estimado" for that reason. `migrations.test.ts` asserted a hardcoded migration count; it now counts the directory, since that is the same staleness that left `read-trips-routes.test.ts` asserting a pre-T31 value.

### T43: Give every driver an account of their own

**Status**: Complete

**What**: Replace the fixed demo user with real accounts: registration, sign-in, bearer sessions, and ownership checks on every route that touches a trip.
**Where**: migration 003, `password` domain, authentication service, JWT plugin and guard, auth routes, every trip/vehicle service and route, API client, session store, sign-in page, routing, and the native upload plugin
**Depends on**: T42
**Requirement**: TRIP-12, TRIP-13
**Done when**: every trip and vehicle route rejects a missing, malformed or expired token identically; an account cannot read, finish or cancel another account's trip and is told the trip does not exist; one account's active trip neither blocks nor leaks into another's; the first registration adopts the legacy row so the trips already recorded stay in the history; a wrong password and an unknown address are indistinguishable in shape and in timing; the Android uploader carries the token on its own requests.
**Tests**: password hashing units, authentication integration suite covering isolation, adoption, duplicate addresses and the identical failures, plus client, sign-in page and routing tests
**Gate**: Quick Web plus strict check/build and the full API suite against PostGIS

**Evidence**: the schema was already scoped by `user_id`, so the work was threading the caller through four services and guarding the routes, not reshaping the data. The native upload plugin issues its own `HttpURLConnection` requests outside the WebView, so it needs the token passed into `configure()` — missing that would have left background upload silently unauthorised.

### T44: Measure the stopped time, then narrate it

**Status**: Complete

**What**: Count every stationary stretch as stopped time, and add an optional model-written note beside the deterministic summary, discarded automatically when it quotes a figure it was not given.
**Where**: `segments` domain (shared with the fuel estimate), `trip-narrative` domain, Anthropic narrator, migration 004, finish use case, contracts, trip detail page
**Depends on**: T43
**Requirement**: TRIP-08, TRIP-09, TRIP-13
**Done when**: a trip that stood still for a minute reports that minute, and the moving average reflects it; the note receives only pre-formatted values and never a coordinate; a note quoting an unmeasured figure is discarded rather than corrected; a trip finishes normally with no key, a failing call or a rejected note; the deterministic summary is never replaced.
**Tests**: segment/idle units, narrative fact-building and the invented-number guard, integration covering storage, payload contents, discard, model outage and the newly visible stopped minutes, plus detail-page rendering
**Gate**: Quick Web plus strict check/build and the full API suite against PostGIS

**Evidence**: the real 12 km trip of 2026-08-26 was 24% stationary and reported "nenhuma parada detectada", because the stop detector's three-minute floor never matches city traffic — the longest wait that day was 75 s. Running the new code over those 877 production points yields 7,8 min stopped and a 29,8 km/h moving average, matching an independent analysis of the same track. Two existing suites asserted the old stopped time; those expectations encoded the defect and were corrected.

## Phase Execution Map

```text
Phase 1: T1 → T2 → T3 → T4 → T5 → T6 → T7
                                            ↓
Phase 2: T8 → T9 → T10 → T11 → T12 → T13 → T14 → T15
                                                   ↓
Phase 3: T16 → T17 → T18 → T19 → T20 → T21 → T22
                                            ↓
Phase 4: T23 → T24 → T25 → T26 → T27
```

All dependencies follow the primary sequential chain. Earlier transitive dependencies remain satisfied by the preceding tasks.

## Task Granularity Check

| Task group | Scope                                                        | Status                |
| ---------- | ------------------------------------------------------------ | --------------------- |
| T1–T7      | one cohesive configuration/package/provider deliverable each | ✅ Granular           |
| T8–T10     | one domain function/contract each                            | ✅ Granular           |
| T11        | one repository adapter and its interface                     | ✅ Cohesive exception |
| T12–T15    | one REST operation or cohesive read pair each                | ✅ Granular           |
| T16–T17    | one infrastructure boundary each                             | ✅ Granular           |
| T18–T22    | one user journey/page concern each                           | ✅ Granular           |
| T23–T25    | one native/test/docs deliverable each                        | ✅ Granular           |
| T26        | one cohesive coarse-GPS start correction                     | ✅ Cohesive exception |
| T27        | one isolated production deployment topology                  | ✅ Cohesive exception |

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows          | Status |
| ---- | ---------------------- | ---------------------- | ------ |
| T1   | none                   | start                  | ✅     |
| T2   | T1                     | T1→T2                  | ✅     |
| T3   | T2                     | T2→T3                  | ✅     |
| T4   | T3                     | T3→T4                  | ✅     |
| T5   | T4                     | T4→T5                  | ✅     |
| T6   | T5                     | T5→T6                  | ✅     |
| T7   | T6                     | T6→T7                  | ✅     |
| T8   | T7                     | phase boundary T7→T8   | ✅     |
| T9   | T8                     | T8→T9                  | ✅     |
| T10  | T9                     | T9→T10                 | ✅     |
| T11  | T10                    | T10→T11                | ✅     |
| T12  | T11                    | T11→T12                | ✅     |
| T13  | T12                    | T12→T13                | ✅     |
| T14  | T13                    | T13→T14                | ✅     |
| T15  | T14                    | T14→T15                | ✅     |
| T16  | T15                    | phase boundary         | ✅     |
| T17  | T16                    | T16→T17                | ✅     |
| T18  | T17                    | T17→T18                | ✅     |
| T19  | T18                    | T18→T19                | ✅     |
| T20  | T19                    | T19→T20                | ✅     |
| T21  | T20                    | T20→T21                | ✅     |
| T22  | T21                    | T21→T22                | ✅     |
| T23  | T22                    | phase boundary T22→T23 | ✅     |
| T24  | T23                    | T23→T24                | ✅     |
| T25  | T24                    | T24→T25                | ✅     |
| T26  | T25                    | T25→T26                | ✅     |
| T27  | T26                    | T26→T27                | ✅     |

## Test Co-location Validation

| Tasks                   | Code Layer                      | Matrix Requires | Task Says                  | Status |
| ----------------------- | ------------------------------- | --------------- | -------------------------- | ------ |
| T1,T4,T23,T25           | config/infra/docs               | none + build    | none + build               | ✅     |
| T2,T7,T8,T9,T10,T16,T17 | schemas/domain/providers/client | unit            | unit in same commit        | ✅     |
| T3,T5,T11–T15           | DB/routes/repository            | integration     | integration in same commit | ✅     |
| T6,T18–T22              | React                           | component       | component in same commit   | ✅     |
| T24                     | full user flow                  | e2e             | e2e                        | ✅     |
| T26                     | contract/API/React/full flow    | all affected    | unit/integration/e2e       | ✅     |
| T27                     | deployment config and live VPS  | build + smoke   | config/build/public probes | ✅     |

## Delegation Packing

The original 25 tasks across four phases packed into three sequential whole-phase batches; T26 is a post-validation correction executed atomically after user acceptance feedback:

1. Worker 1: Phase 1 — T1–T7 (7 tasks).
2. Worker 2: Phase 2 — T8–T15 (8 tasks).
3. Worker 3: Phases 3–4 — T16–T25 (10 tasks; final 3-task tail folded into the preceding batch).

After T27, an independent Verifier runs the build gate, spec-anchored coverage audit and discrimination sensor before completion.
