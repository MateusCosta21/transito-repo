# T26 — Coarse Initial GPS Validation

**Date**: 2026-08-11
**Spec**: `.specs/features/trip-tracking-mvp/spec.md` (`TRIP-01`, `TRIP-04`)
**Task**: `.specs/features/trip-tracking-mvp/tasks.md` (`T26`)
**Diff range**: `a7876db..c3708cd`
**Verifier**: independent sub-agent (author != verifier)
**Verdict**: **PASS**

## Task Completion

| Task | Status | Notes                                                                                                                          |
| ---- | ------ | ------------------------------------------------------------------------------------------------------------------------------ |
| T26  | Done   | One atomic implementation commit, `c3708cd fix(trips): start while waiting for precise GPS`; no blocked or partial item found. |

## Spec-Anchored Acceptance Evidence

Evidence-or-zero and the payload/conjunction rule were applied to every T26 outcome.

| Criterion                                    | Spec-defined outcome                                                                                                                                              | `file:line` + exact assertion                                                                                                                                                                                                                                              | Result |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Valid coarse initial reading                 | Accuracy `5000` creates a `201` trip in `ACTIVE`, preserves the coarse timestamp and returns no accepted route points.                                            | `apps/api/test/integration/trip-routes.test.ts:78` — `expect(response.statusCode).toBe(201)` at line 89 and exact `{ status: 'ACTIVE', startedAt: coarseLocation.recordedAt, acceptedPoints: [] }` at lines 90–94.                                                         | PASS   |
| Coarse persistence boundary                  | The coarse sample anchors `start_location` but creates zero `trip_locations`.                                                                                     | `apps/api/test/integration/trip-routes.test.ts:95` — direct PostGIS query and exact equality `{ location_count: '0', start_latitude, start_longitude }` at lines 95–112. The response `startedAt` is read from the inserted trip row, covering the persisted `started_at`. | PASS   |
| Precise initial behavior unchanged           | Accuracy within `50 m` remains the first accepted point and one location row is persisted.                                                                        | `apps/api/test/integration/trip-routes.test.ts:49` — exact `201`, `ACTIVE`, `startedAt`, full accepted point and generated ID at lines 49–70; exact DB count `1` at lines 71–75.                                                                                           | PASS   |
| Start contract remains strict where required | Start accepts a valid coarse measurement, while route-point validation still rejects accuracy above `50`; invalid initial accuracy remains rejected.              | `apps/api/test/unit/shared-contracts.test.ts:49` — exact parsed coarse payload and `locationSampleSchema...success === false` at lines 49–55; `0` and `NaN` initial accuracy both assert `false` at lines 57–63.                                                           | PASS   |
| Invalid coordinates remain rejected          | Latitude/longitude outside geographic bounds remain invalid, and the API creates no trip.                                                                         | `apps/api/test/unit/shared-contracts.test.ts:28` — all coordinate boundaries assert `false` at lines 28–39; `apps/api/test/integration/trip-routes.test.ts:166` — invalid latitude asserts `400 LOCATION_INVALID` and zero trip rows.                                      | PASS   |
| Start page does not block coarse GPS         | A coarse sample is sent unchanged to the API and successful start navigates to the active trip.                                                                   | `apps/web/src/pages/StartTripPage.test.tsx:143` — exact coarse payload in `toHaveBeenCalledWith` at lines 143–154 and visible active-trip heading at line 150. Invalid `0`/`NaN` readings show the exact actionable error and never call start at lines 157–174.           | PASS   |
| Active page waits and filters locally        | With zero accepted points, the waiting status is visible; a coarse watch sample is neither enqueued nor flushed; the next precise sample is enqueued and flushed. | `apps/web/src/pages/ActiveTripPage.test.tsx:112` — visible waiting state at line 127, coarse `5000` and negative enqueue/flush assertions at lines 129–138, precise `8` and exact enqueue/flush assertions at lines 140–148.                                               | PASS   |
| Full browser outcome                         | Real Compose flow starts from browser accuracy `5000`, shows waiting, persists zero points, then accepts a precise point and removes waiting before finish.       | `tests/browser/trip-mobile-flow.spec.ts:104` — accuracy `5000` at line 110, waiting and exact `acceptedPoints: []` at lines 113–120, precise point persistence and waiting removal at lines 122–130, successful finish navigation at lines 131–132.                        | PASS   |

**Spec-anchored status**: 8/8 T26 outcomes matched; 0 uncovered criteria; 0 spec-precision gaps.

## Regression and Edge-Case Review

| Check                                                     | Evidence                                                                                                                                                                               | Result |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Coarse sample never becomes distance/path data            | Backend exact zero-row assertion plus active-page negative enqueue assertion.                                                                                                          | PASS   |
| First precise watch sample is accepted after coarse start | Component exact enqueue/flush and Playwright persisted-point polling.                                                                                                                  | PASS   |
| Existing precise start remains atomic                     | Existing PostGIS route test asserts the complete point and one row.                                                                                                                    | PASS   |
| Invalid coordinate/accuracy validation is not relaxed     | Separate initial/route schemas and exact unit/API assertions.                                                                                                                          | PASS   |
| No test was weakened or skipped                           | Diff replaces the obsolete “coarse is invalid” expectation with the new specified outcome; invalid `0`/`NaN` and coordinate tests remain. Executed suites reported zero skipped tests. | PASS   |

## Gate Results

| Command                                                                                                | Result                                                                          |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `git status --short --branch`; `git diff --check`                                                      | PASS before report; clean `main` at `c3708cd`.                                  |
| `npm run format:check`                                                                                 | PASS; all matched files use Prettier style.                                     |
| `npm run check`                                                                                        | PASS; strict TypeScript and ESLint for API, web and shared.                     |
| `npm run build`                                                                                        | PASS; API/shared TypeScript and Vite production build, 166 modules.             |
| `npm audit --json`                                                                                     | PASS; 0 vulnerabilities across 456 dependencies.                                |
| `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npm run test:all -w @trip/api` | PASS; 31/31 unit and 38/38 real PostGIS integration tests, 69 total, 0 skipped. |
| `npm run test:unit -w @trip/web`                                                                       | PASS; 64/64 tests, including the new Start/Active coarse cases, 0 skipped.      |
| `POSTGRES_PASSWORD=local-test docker compose build`                                                    | PASS; API, migrate and web images built.                                        |
| `POSTGRES_PASSWORD=local-test docker compose up -d --wait db migrate api web`                          | PASS; migration completed and db/API/web became healthy.                        |
| `POSTGRES_PASSWORD=local-test docker compose run --rm e2e npm run test:e2e`                            | PASS on unchanged rerun; 6/6 full-stack browser tests, including T26.           |

**Test count before T26**: 133 (65 API + 63 web + 5 browser).
**Test count after T26**: 139 (69 API + 64 web + 6 browser).
**Delta**: +6; no skips.

The first browser invocation passed the T26 scenario, then timed out in the pre-existing offline-reconnection scenario while waiting for `0 pontos pendentes`, leaving two serial tests unexecuted. An unchanged full rerun immediately passed all 6/6. This is recorded as a non-blocking flakiness observation because the scoped T26 scenario passed in both runs and the complete required gate passed without code/test changes.

## Discrimination Sensor

| Mutation | Scratch location                                                                      | Expected kill                                                                                                               | Result                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1       | Detached `/tmp/transito-verifier-t26`, `apps/api/src/application/trips/start-trip.ts` | Changed the acceptance boundary from `<= GPS_MAX_ACCURACY_METERS` to `<= 5000`, which attempts to persist the coarse point. | KILLED: targeted real-PostGIS `trip-routes.test.ts` exited 1; coarse test expected `201` and received `500` from the DB accuracy constraint (5 passed, 1 failed). |

**Sensor depth**: lightweight, highest-risk persistence boundary.
**Result**: 1/1 killed. The temporary worktree and mutation were removed; the real tree was untouched.

## Code Quality

| Principle                                              | Result                                                                                                                     |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Minimal implementation and no speculative feature      | PASS — one initial-location schema split, one repository flag and scoped UI filtering/status.                              |
| Surgical diff and existing patterns                    | PASS — 17 files are implementation/tests/spec metadata directly tied to T26.                                               |
| Payload/conjunction assertions                         | PASS — status, timestamp, coordinates, accepted points, row count, UI state and queue effects are asserted by value/state. |
| Per-layer coverage                                     | PASS — shared contract, service/repository through PostGIS, React components and full browser flow.                        |
| Formatting, strict checks, build and dependency policy | PASS.                                                                                                                      |

## Requirement Traceability

| Requirement | Previous            | Current                                     |
| ----------- | ------------------- | ------------------------------------------- |
| TRIP-01     | Complete (T19, T26) | Verified for T26                            |
| TRIP-04     | Complete (T19)      | Verified for T26 waiting/precise transition |

## Summary

**Overall**: **READY — PASS**

T26 satisfies the specified coarse-initial GPS recovery without contaminating accepted route points or weakening invalid-input validation. Precise initial behavior remains unchanged, the frontend transitions correctly from waiting to precise tracking, all proportional gates pass, and the mutation sensor proves the PostGIS test detects an erroneous coarse-point insertion.

No lessons were recorded because this validation is a clean PASS with no surviving mutant, failed AC, spec-precision gap or implementation deviation.
