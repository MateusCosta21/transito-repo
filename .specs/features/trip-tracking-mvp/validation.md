# MVP de Registro de Viagens — Validation

**Date**: 2026-08-10
**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Correction diff**: `7ddfc80..bf9dc41`
**Prior implementation validation range**: `6cddbc1^..7ddfc80`
**Verifier**: fresh independent correction sub-agent (author != verifier)
**Verdict**: **PASS**

## Scope and Task Completion

This pass re-verifies the three gaps in the prior independent report: the conjunctive TRIP-04 active-screen assertions, typed/privacy-safe TRIP-14 rejection logging, and the repository Prettier gate. Proportional regression included the affected and full API suites, all web unit/component tests, strict checks, dependency audit, a rebuilt healthy Compose stack, and all five mobile Playwright scenarios.

| Correction                              | Status | Notes                                                                                                       |
| --------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------- |
| TRIP-04 assertion strengthening         | PASS   | Exact initial and refreshed visible values are asserted in one accepted-snapshot flow.                      |
| TRIP-14 typed structured rejection logs | PASS   | Both typed reasons are preserved/logged; external response shape and persistence behavior remain unchanged. |
| Repository formatting                   | PASS   | The declared repository-wide Prettier check exits 0.                                                        |

The working tree was clean before this report was replaced. The verifier did not modify implementation or tests.

## Spec-Anchored Correction Coverage

Evidence-or-zero was reapplied to every previously failed conjunction.

| Requirement / criterion                   | Spec-defined outcome                                                                                                                                                                                    | `file:line` + exact assertion evidence                                                                                                                                                                                                                                                                                                                                                   | Result |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| TRIP-04 active state                      | Active UI shows the heading, live clock, distance, moving time, stopped time, stop count, accepted-only map, and enabled finish action.                                                                 | `apps/web/src/pages/ActiveTripPage.test.tsx:113-123` — controlled `Date.now`; exact heading; `00:05:00`; `1,25 km`; `00:04:00`; `00:01:00`; `1`; enabled `Finalizar viagem`; map `data-points="1"`.                                                                                                                                                                                      | PASS   |
| TRIP-04 accepted refresh                  | After a valid point is queued, acknowledged, and returned in the accepted snapshot, every applicable visible metric and the path update from server-accepted state.                                     | `apps/web/src/pages/ActiveTripPage.test.tsx:124-141` — exact refreshed `2,5 km`, `00:06:00`, `00:05:00`, `00:01:00`, `2`, exact enqueue payload, flush call, and map `data-points="2"`. Production binds those fields and accepted points at `apps/web/src/pages/ActiveTripPage.tsx:146-180`.                                                                                            | PASS   |
| TRIP-14 typed reasons                     | Structured rejection logs discriminate low accuracy from implausible speed rather than hard-code one reason.                                                                                            | `apps/api/src/domain/trips/trip-metrics.ts:5-10` defines `RejectionReason = 'LOW_ACCURACY' \| 'IMPLAUSIBLE_SPEED'` and `MetricRejection`; exact production reasons originate at lines 40-46 and 53-63. `apps/api/src/application/trips/record-locations.ts:68-83` preserves typed new-point rejections.                                                                                  | PASS   |
| TRIP-14 log payload and privacy           | Each rejection log contains trip ID, point ID, `event: 'location_rejected'`, and the exact reason, without full coordinates.                                                                            | `apps/api/test/integration/record-locations-routes.test.ts:105-167` — captured JSON logs are asserted in order with exact `IMPLAUSIBLE_SPEED` and `LOW_ACCURACY` values; the assertion at lines 163-167 proves every rejection log omits `latitude`, `longitude`, and `locations`. Production payloads are at `apps/api/src/presentation/http/trip-routes.ts:61-91`.                     | PASS   |
| TRIP-14 unchanged route/database behavior | Speed rejection remains a `200` partial acknowledgement; schema-level low accuracy remains `400`; only initial + plausible point persist; internal rejection detail does not alter the public response. | `apps/api/test/integration/record-locations-routes.test.ts:65-103` asserts exact partial response/snapshot and DB count `2`; lines 124-141 assert `200` and `400`; lines 168-172 assert DB count remains `2`. `apps/api/src/presentation/http/trip-routes.ts:79,93-97` retains `LOCATION_INVALID`/`400` and reconstructs the original public response without internal `rejectedPoints`. | PASS   |
| Repository format                         | All files match the declared Prettier configuration.                                                                                                                                                    | `npm run format:check` — exit 0: `All matched files use Prettier code style!`                                                                                                                                                                                                                                                                                                            | PASS   |

**Correction status**: **3/3 prior gaps resolved; 0 surviving gaps; 0 spec-precision gaps.** The prior report's independently established evidence for TRIP-01–03, TRIP-05–13, and TRIP-15 remains valid and the proportional regression gates below found no regression.

## Edge and Conjunction Checks

| Check                               | Evidence                                                                                                                                                            | Result |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Accepted-only UI state              | Refreshed values and map count appear only after exact queue + flush flow (`ActiveTripPage.test.tsx:124-141`).                                                      | PASS   |
| Low accuracy                        | Exact `400`, exact `LOW_ACCURACY` log, no coordinate fields, and unchanged row count (`record-locations-routes.test.ts:119-172`).                                   | PASS   |
| Implausible speed                   | Exact partial `200` response/snapshot, exact `IMPLAUSIBLE_SPEED` log, and only two persisted locations (`record-locations-routes.test.ts:65-172`).                  | PASS   |
| Public API compatibility            | `rejectedPoints` is internal service data; the route returns only the pre-existing accepted IDs, rejected IDs, and snapshot (`trip-routes.ts:93-97`).               | PASS   |
| Existing stable envelopes/redaction | Validation/rate-limit code and request-ID assertions remain at `apps/api/test/integration/app.test.ts:88-127`; secret-redaction assertions remain at lines 129-155. | PASS   |

## Gate Results

| Command                                                                                                                                                                         | Result                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run format:check`                                                                                                                                                          | PASS, exit 0; all matched files use Prettier style.                                          |
| `npm run check`                                                                                                                                                                 | PASS, exit 0; strict TypeScript and ESLint for API, web, and shared.                         |
| `npm audit --json`                                                                                                                                                              | PASS, exit 0; 0 vulnerabilities across 456 dependencies (0 info/low/moderate/high/critical). |
| `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npx vitest run test/integration/record-locations-routes.test.ts --maxWorkers=1 --fileParallelism=false` | PASS; affected ingestion suite 7/7.                                                          |
| `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npm run test:all -w @trip/api`                                                                          | PASS; 26/26 unit + 36/36 PostGIS integration = 62/62, 0 skipped.                             |
| `npm run test:unit -w @trip/web`                                                                                                                                                | PASS; 57/57, 0 skipped.                                                                      |
| `POSTGRES_PASSWORD=local-test docker compose up -d --build --wait db migrate api web`                                                                                           | PASS; images built and db/API/web reached healthy state; migration exited successfully.      |
| `POSTGRES_PASSWORD=local-test docker compose run --rm e2e npm run test:e2e`                                                                                                     | PASS; 5/5 Pixel 7 full-stack Playwright scenarios, 0 skipped.                                |

**Current automated count**: 124 passing checks (62 API + 57 web + 5 browser), 0 failed, 0 skipped in the executed suites. The correction adds one API integration test over the prior 123-test report; no test was deleted or weakened.

## Discrimination Sensor

| Mutation | Scratch target                                                                                   | Behavior fault                                                                       | Target result                                                                                                                                                                                           | Killed?       |
| -------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| M1       | Detached `/tmp/transito-correction-sensor` worktree, `apps/web/src/pages/ActiveTripPage.tsx:169` | Rendered `stoppedDurationMs` in the moving-time field instead of `movingDurationMs`. | Targeted `ActiveTripPage.test.tsx` run exited 1; the corrected assertion at line 119 could not find exact moving time `00:04:00` and reported the wrong rendered `00:01:00` value (1 failed, 6 passed). | PASS — killed |

**Sensor depth**: lightweight and proportional to the corrected TRIP-04 assertion gap.
**Result**: 1/1 killed. The scratch worktree was forcibly removed and pruned; no mutation reached the real working tree.

## Code Quality and Diff Review

| Principle                       | Result                                                                                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minimum correction scope        | PASS — semantic changes directly address TRIP-04/TRIP-14 plus a logger-stream test seam; the broad remaining diff is declared formatter output and feature/report metadata. |
| Typed rejection flow            | PASS — the reason union is defined at the domain boundary and carried through the service; the route no longer invents the service reason.                                  |
| Privacy-safe structured payload | PASS — payload-value assertions cover both reasons and explicitly reject coordinate/batch fields.                                                                           |
| Spec-anchored UI assertions     | PASS — every conjunctive active-screen value is exact initially and after accepted refresh.                                                                                 |
| No outward API expansion        | PASS — internal typed rejections are stripped when constructing the response.                                                                                               |
| Repository style                | PASS — the declared Prettier check, strict checks, and all proportional regression tests pass.                                                                              |
| Test ownership                  | PASS — corrected tests map directly to TRIP-04, TRIP-14, and the prior validation's done-when conditions.                                                                   |
| Documented guidelines           | PASS — `.specs/features/trip-tracking-mvp/tasks.md` coverage/gate matrix and strong defaults applied.                                                                       |

## Visual Evidence

No new screenshot was required: the correction changes assertions, structured rejection plumbing/logging, and repository formatting without changing the intended visual design. The prior independent Pixel 7 visual evidence remains applicable; the fresh full-stack Pixel 7 Playwright suite passes 5/5.

## Requirement Traceability

| Requirements                    | Verification state                                                   |
| ------------------------------- | -------------------------------------------------------------------- |
| TRIP-04                         | Verified in this correction pass.                                    |
| TRIP-14                         | Verified in this correction pass.                                    |
| TRIP-01–03, TRIP-05–13, TRIP-15 | Prior independent evidence retained; proportional regression passed. |

## Summary

**Overall**: **READY — PASS**

**Spec-anchored correction check**: 3/3 prior gaps resolved; 0 precision gaps.
**Sensor**: 1/1 mutation killed.
**Gate**: 124 passing checks, 0 failed, 0 skipped; repository formatting and dependency audit pass.

The correction at `bf9dc41` closes the prior TRIP-04, TRIP-14, and formatting gaps without changing the external locations response or weakening persistence behavior. No lesson was recorded because this re-verification is a clean PASS with no surviving mutant, failed AC, spec-precision gap, gate failure, or `SPEC_DEVIATION` signal.
