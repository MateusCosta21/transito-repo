# T36 — Finalize through Capacitor native HTTP — Validation

**Date**: 2026-08-12
**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Task**: `.specs/features/trip-tracking-mvp/tasks.md` — T36
**Diff range**: `052ea13..b8553f9`
**Implementation commit**: `b8553f9` (`fix(android): send JSON body when finishing trips`)
**Verifier**: independent sub-agent (author != verifier)
**Verdict**: **PASS — READY**

## Task Completion

| Task                   | Status | Evidence                                                                                                                             |
| ---------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| T36 implementation     | Done   | `finishTrip` sends an explicit JSON body; its request-shape test and Android version metadata are committed in `b8553f9`.            |
| T36 release acceptance | Done   | The public 1.2 APK matches the expected SHA-256; production finalization is idempotently successful and preserves the recorded trip. |

## Spec-Anchored Acceptance Evidence

| Criterion                     | Spec-defined outcome                                                                                         | `file:line` + assertion/evidence                                                                                                                                                                                                                                                            | Result |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Finish request shape          | `finishTrip` sends `POST` with the exact serialized empty JSON object `body: '{}'` and JSON request headers. | `apps/web/src/infrastructure/api/trip-api-client.test.ts:103-110` — `toHaveBeenCalledWith(... expect.objectContaining({ method: 'POST', body: '{}', headers: { Accept: 'application/json', 'Content-Type': 'application/json' } }))`; implementation at `trip-api-client.ts:78-83,118-123`. | PASS   |
| Idempotent production finish  | Repeating finish returns the same final result without duplicating data.                                     | Direct public probe on 2026-08-12: `POST /api/v1/trips/2c6b5caf-32ce-4bc5-912c-7fe8f140c14e/finish` with `Content-Type: application/json` and body `{}` returned HTTP 200, trip `FINISHED`, 477 points, 6532.722731073724 m and one stop.                                                   | PASS   |
| No active trip afterward      | The finalized trip is no longer returned as active.                                                          | Direct public probe: `GET /api/v1/trips/active` returned HTTP 204 after finish.                                                                                                                                                                                                             | PASS   |
| Recorded route remains intact | Finalization does not lose any of the production trip's 477 points or its 6.53 km result.                    | Direct public `GET /api/v1/trips/2c6b5caf-32ce-4bc5-912c-7fe8f140c14e` returned HTTP 200 with `FINISHED`, 477 points, 6532.722731073724 m and one stop, exactly matching the finish response.                                                                                               | PASS   |
| Android release metadata      | Release is version name 1.2 and version code 3.                                                              | `apps/web/android/app/build.gradle:10-11` — `versionCode 3`, `versionName "1.2"`; public artifact URL and hash below bind the released file to this build.                                                                                                                                  | PASS   |

**Status**: 5/5 scoped T36 outcomes match exact expected values; 0 uncovered criteria and 0 spec-precision gaps.

## Discrimination Sensor

The mutation ran in detached scratch worktree `/tmp/transito-t36-verify.RHY2bv`; the implementation worktree was not modified and the scratch worktree was removed.

| Mutation | Fault                                                 | Result                                                                                                                                                                                                                      |
| -------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1       | Removed `body: '{}'` from `TripApiClient.finishTrip`. | **KILLED** — targeted test exited 1 at `trip-api-client.test.ts:103`; received request lacked both `body: '{}'` and `Content-Type: application/json`, while the assertion required both exact values. Other 4 tests passed. |

**Sensor depth**: lightweight, proportional to the one-line request-shape hotfix.
**Result**: 1/1 killed, 0 survived — **PASS**.

## Gate Check

| Gate/evidence                                        | Result                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quick Web — `npm run test:unit -w @trip/web`         | PASS — 14 files, 76/76 tests, 0 failed, 0 skipped.                                                                                                                                                                                       |
| Strict Web — `npm run check -w @trip/web`            | PASS — TypeScript and ESLint exited 0.                                                                                                                                                                                                   |
| Web production build — `npm run build -w @trip/web`  | PASS — 176 modules transformed and Vite build completed.                                                                                                                                                                                 |
| Diff integrity — `git diff --check 052ea13..b8553f9` | PASS.                                                                                                                                                                                                                                    |
| Android assembly                                     | Not independently rerunnable on this host because Java/`JAVA_HOME` is absent. Release evidence is supplied by the byte-valid public APK with the exact requested hash; this is a verifier-environment limitation, not a product failure. |
| Full Compose build                                   | Not required for this one-line client hotfix and not runnable without the deployment-only `POSTGRES_PASSWORD`. The proportional web gates and live production probes cover the changed behavior.                                         |

**Test count before T36**: 75 web unit tests (prior T35 validation).
**Test count after T36**: 76 web unit tests.
**Delta**: +1; no deletion, weakening, skip or disable mechanism found.

## Public APK and Production Evidence

| Check             | Result                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APK URL           | `https://diario-estrada.187-77-247-211.sslip.io/diario-de-estrada-1.2-debug.apk?build=b8553f9` — HTTP 200, 4,917,219 bytes, `application/octet-stream`. |
| SHA-256           | `875687dc8cb26ef817f9798f122e5d6627c35e73c7777441429b8814b22b5009` for both the existing local artifact copy and a fresh public download.               |
| APK integrity     | `unzip -t` PASS; no compressed-data errors.                                                                                                             |
| Runtime health    | Public `/health/live` and `/health/ready` both returned HTTP 200.                                                                                       |
| Finish acceptance | HTTP 200 with 477 points and 6532.722731073724 m; repeated operation remained idempotent.                                                               |
| Post-finish state | `/api/v1/trips/active` returned 204; persisted detail returned 200 with the same 477 points and distance.                                               |

## Code Quality

| Principle                                 | Status                                                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Minimum code / no unnecessary abstraction | PASS — one explicit request body line addresses the native transport incompatibility.                                                 |
| Surgical changes / no scope creep         | PASS — runtime change is confined to finish request construction; test, version metadata and execution records are directly required. |
| Matches existing patterns                 | PASS — uses the existing request wrapper, whose body-sensitive header logic supplies exact JSON headers.                              |
| Payload/conjunction rule                  | PASS — the test asserts method, exact body and both headers together, not merely that fetch occurred.                                 |
| Spec-anchored outcome                     | PASS — asserted body/header values match T36's exact Done-when language.                                                              |
| Test discrimination                       | PASS — removal of the required body makes the test fail for both missing body and missing content type.                               |
| Documented guidelines                     | PASS — `.specs/features/trip-tracking-mvp/tasks.md` matrix and `tlc-spec-driven` coding principles followed.                          |

## Edge Cases

- [x] Empty POST is serialized as valid JSON instead of relying on platform-dependent empty-body media type behavior.
- [x] Repeated finalization remains HTTP 200 and returns the persisted final result.
- [x] Finalization preserves the full point collection and metrics.
- [x] No active trip remains after finalization.

## Requirement Traceability

| Requirement                                     | Previous Status         | Validation Status                       |
| ----------------------------------------------- | ----------------------- | --------------------------------------- |
| TRIP-07 — transactional/idempotent finalization | Complete (T14)          | Verified for T36 native HTTP correction |
| TRIP-13 — Capacitor/native boundary             | Complete (T7, T23, T25) | Verified for T36 release request shape  |

## Ranked Gaps

None. The local verifier host lacks a JDK and deployment secret for redundant broad builds, but the changed web boundary passed its proportional gates, the exact mutant was killed, and the released APK plus live production outcomes were independently probed.

## Lessons

Clean PASS: no surviving mutant, failed AC, spec-precision gap, gate failure in the proportional scope, or `SPEC_DEVIATION`; no lesson recorded.

## Summary

**Overall**: **READY — PASS**.

- **Spec-anchored check**: 5/5 scoped outcomes matched; 0 precision gaps.
- **Gate**: 76/76 web tests, strict check and production build passed.
- **Sensor**: 1 mutation injected, 1 killed, 0 survived.
- **Release**: APK 1.2/code 3 at the requested URL has the exact expected SHA-256.
- **Production**: finish 200, active 204, detail preserved 477 points and 6.53 km.
