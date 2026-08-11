# T28–T33 Native Trip Tracking Re-validation

**Date**: 2026-08-11
**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Diff range**: `5c37c53..45aee65`
**Implementation commits**: `21cf1ad`, `69c469a`, `71cf11f`, `aeb1b8a`, `5b42175`, `1378d51`
**Gate correction**: `3cac8bf`
**Verifier correction**: `45aee65`
**Verifier**: fresh independent correction re-verifier (author != verifier)
**Verdict**: **PASS — READY**

## Task Completion

| Task | Status | Evidence |
| --- | --- | --- |
| T28 | Done | Stationary-noise exact-zero fixture and unchanged movement fixture pass. |
| T29 | Done | Exact native Waze URL and HTTPS fallback assertions pass; packaged capability present. |
| T30 | Done | Foreground background-location provider/native HTTP are covered and packaged. |
| T31 | Done | Movement, geocoding, arrival predicates and manual finish are covered. |
| T32 | Done and released | Exact accepted-arrival persistence gate is covered, killed by mutation, and present in public bundles. |
| T33/T34 | Done and released | Await barrier is present in source/public bundles; T34's macrotask-draining assertion kills deletion of that barrier. |

## Spec-Anchored Acceptance Evidence

| Criterion | Spec-defined outcome | `file:line` + assertion/evidence | Result |
| --- | --- | --- | --- |
| T28 stationary noise | False `1.19 m/s` stationary readings keep distance/average/maximum exactly zero; real 111.195 m movement remains. | `apps/api/test/unit/trip-metrics.test.ts:61-83` — three `toBe(0)` assertions; `:31-49` — exact movement metrics. | PASS |
| T29 Waze launch | Installed Waze receives exact encoded `waze://`; absent Waze receives exact HTTPS URL. | `apps/web/src/features/trips/waze.test.ts:28-50` — exact URL and launcher payload assertions. | PASS |
| T30 native capture | Android uses visible foreground-service capture/native HTTP; web remains foreground-only. | `apps/web/src/infrastructure/location/location-provider.test.ts` — provider selection, complete sample payload, notification and idempotent stop assertions; APK inspection confirms packaged plugin/config. | PASS |
| T31 movement/geocoding | Jitter does not start; coherent movement does; resolved coordinates enter exact start payload. | `apps/web/src/features/trips/trip-lifecycle.test.ts:21-26`; `apps/web/src/pages/StartTripPage.test.tsx:166-217`. | PASS |
| T31 arrival predicate | Accuracy <=30 m, speed <=2 m/s and distance <=60 m are conjunctive. | `apps/web/src/features/trips/trip-lifecycle.test.ts:29-34` — true case plus far/fast/imprecise false branches. | PASS |
| T32 accepted arrival before finish | Finish only after refreshed snapshot contains the exact arrival `clientPointId`; rejected arrival leaves trip/watch active. | `apps/web/src/pages/ActiveTripPage.test.tsx:232-276`; production gate `ActiveTripPage.tsx:90-107`. | PASS |
| T33 Waze barrier | Movement while Waze promise is pending must not create a trip; Waze resolution releases the same movement. | `apps/web/src/pages/StartTripPage.test.tsx:166-220`; `:203-206` drains a real macrotask inside `act` while Waze remains pending, then asserts exact zero start calls; production await `StartTripPage.tsx:81-102`. | PASS |
| Manual finish | Manual finish remains available. | `apps/web/src/pages/ActiveTripPage.test.tsx` manual-finalization case and rendered action. | PASS |

**Status**: 8/8 scoped outcomes have spec-anchored, discriminating evidence; 0 uncovered criteria and 0 spec-precision gaps.

## Corrected Gate Results

| Gate | Result |
| --- | --- |
| Quick API: `npm run test:unit -w @trip/api` | PASS — 32/32, 0 skipped. |
| Quick Web: `npm run test:unit -w @trip/web` | First earlier run: 1 unrelated `TripDetailPage` loading timeout; immediate isolated rerun 5/5 PASS. Final T34 real targeted run: 13/13 PASS, 0 skipped. Classified non-reproducible/non-scoped, but retained here. |
| API check: `npm run check -w @trip/api` | PASS. |
| Web check: `npm run check -w @trip/web` | PASS. |
| Build: `docker compose build` with required password supplied | PASS; fresh web image produced, API/migrate cache reused. |
| Full API / Full Browser | Not re-run in this correction pass; prior independent run recorded browser 6/6 and remote production health is current. This omission is not the verdict driver. |

Test diff adds 268 lines and removes 4 across the six scoped test files; no skipped/deleted test mechanism or weakened assertion was found. `git diff --check 5c37c53..3cac8bf` passes.

## Public Web, VPS and APK

| Probe | Result |
| --- | --- |
| Public web | HTTPS 200; current JS contains the T32 exact-ID conjunction and T33 promise/`await` barrier. |
| `/health/live` | `200 {"status":"ok"}`. |
| `/health/ready` | `200 {"status":"ready","postgis":"3.4 ..."}`. |
| Public APK query `?build=1378d51` | HTTP 200, 5,321,756 bytes, ZIP integrity PASS. |
| APK SHA-256 | `ce49cb0e65b4ed989aab38bd811791f9bbb89b32ebf6e2c17a9af1532772f7de`; exact match across public download, workspace artifact and remote build output. |
| APK bundle | Contains both T32 and T33 production behavior. |
| APK signature | `apksigner verify`: v1/v2 valid, one Android Debug signer. |
| Remote build provenance | Source contains exact T32/T33 behavior; JDK 21, compile/target API 35; retained 5,321,756-byte build output. Prior build log records 168 successful tasks. T34 is test-only and does not change the APK. |
| Production isolation | API runs as `node`, web as uid `101`; db/API/web publish no host ports; proxy alone binds 443; live containers healthy. |

## Discrimination Sensor

Scratch-only detached worktrees were used and discarded; the implementation tree remained untouched.

| Mutation | Fault | Result |
| --- | --- | --- |
| M1 (T32) | Removed `arrivalWasPersisted &&`. | **KILLED** — rejected-arrival test failed because capture stopped. |
| M2 (T33, before T34) | Removed `await navigationOpened`. | **SURVIVED** — the original negative assertion returned before the continuation. |
| M3 (T34 re-verification) | Removed `await navigationOpened` from `45aee65`. | **KILLED** — the corrected test failed at `StartTripPage.test.tsx:206` with the exact premature `startTrip` payload. |

**Sensor depth**: proportional lightweight, correction-boundary mutations plus exact re-test of the formerly surviving mutant.
**Final result**: T32 1/1 killed; T33 after T34 1/1 killed — **PASS**.

## Code Quality

Scoped source changes are surgical, match existing patterns and implement the requested behavior. T32 meets the payload/conjunction rule. T34 adds only the minimum temporal synchronization needed to prove T33's pending-Waze invariant and now demonstrates necessity empirically.

## Ranked Gaps

None. The sole T33 discrimination gap is closed by T34. Full API/Browser were not repeated during the narrowly requested T34 delta pass; the earlier evidence and current public/remote probes remain recorded above.

## Requirement Traceability

| Requirement | Result |
| --- | --- |
| TRIP-06 / T28 | Verified |
| TRIP-11 / T29 | Verified and released |
| TRIP-03, TRIP-13 / T30 | Verified and released |
| TRIP-02, TRIP-07 / T32 | Verified and released |
| TRIP-01, TRIP-11 / T33–T34 | Verified, discriminated and released (T34 test-only) |

## Summary

**Overall**: **READY — PASS**. The previous release-staleness and invalid gate-command gaps remain closed: the public APK/web are current, the expected checksum matches exactly, and corrected workspace/build gates execute. T32 and T33 are both implemented, released and independently discriminated; the formerly surviving T33 mutant is killed by T34.

No lesson files were changed because this verifier was explicitly restricted to overwriting only `validation.md`. The correction pass is clean and leaves no unresolved validation signal.
