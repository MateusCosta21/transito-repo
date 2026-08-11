# T35 Physical-Device Hotfix Validation

**Date**: 2026-08-11
**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Diff range**: `9cdc5b9..b29ac87`
**Implementation commits**: `5c79975`, `e42aa65`, `5095794`; test correction `b29ac87`
**Verifier**: fresh independent sub-agent (author != verifier)
**Verdict**: **PASS — READY**

## Task Completion

| Task | Status | Evidence |
| --- | --- | --- |
| T35 implementation | Done | Notification permission, server trip creation, destination storage, active-page watch-before-Waze ordering, and release bump are present in the scoped diff. |
| T35 independent verification | Done | Test correction `b29ac87` closes both prior evidence gaps and kills the formerly surviving destination-persistence mutation. |

## Spec-Anchored Acceptance Evidence

| Criterion | Spec-defined outcome | `file:line` + assertion/evidence | Result |
| --- | --- | --- | --- |
| Android 13+ permission request | After location is granted, native startup requests notification permission; denial maps to `denied`. | `apps/web/src/infrastructure/location/location-provider.test.ts:171` — exact `granted`, request-count, and `denied` assertions; implementation `background-location-provider.ts:41-45`; native bridge `NotificationPermissionPlugin.java:19-30`. | PASS |
| Denial blocks trip/Waze with actionable result | A denied native permission returns before current-position lookup, trip creation, route handoff, or Waze launch, and displays recovery copy naming precise location and notifications. | `StartTripPage.test.tsx:195-216` — native provider, exact actionable copy, and zero `startTrip` calls; implementation `StartTripPage.tsx:58-65`. | PASS |
| Destination and ACTIVE trip persist before handoff | Native start resolves exact destination, creates the exact server trip, stores its destination, then routes with `launchWaze`. | `StartTripPage.test.tsx:165-192` — exact `startTrip` payload and exact `readActiveDestination(tripId)` value; implementation `StartTripPage.tsx:71-76`. | PASS |
| Active page starts watch before automatic Waze | Automatic launch occurs only after `watch()` resolves and its handle is retained. | `ActiveTripPage.test.tsx:127-143` — exact destination plus invocation-order assertion; implementation `ActiveTripPage.tsx:122-144`. | PASS |
| Return cannot be blank | Server trip exists before route handoff; `/start` redirects any fetched active trip to `/active`. | `StartTripPage.test.tsx:226-230` — existing ACTIVE trip redirects without GPS; implementation `StartTripPage.tsx:44,71-76`. | PASS |
| Auto-finish/manual behavior retained | Arrival must be accepted by the server before auto-finish; rejected arrival remains active; manual finish remains available. | `ActiveTripPage.test.tsx:237-244,265-310` — exact finish/stop and rejected-arrival negative assertions; implementation `ActiveTripPage.tsx:99-119,157-173`. | PASS |
| Stationary metric noise behavior retained | Existing domain behavior remains outside this source delta and its full web/API checks are green. | Prior spec evidence remains in `trip-metrics.test.ts`; scoped diff does not touch metric code/tests. | PASS |

**Status**: 7/7 outcomes have sufficient spec-anchored evidence; 0 uncovered criteria and 0 spec-precision gaps.

## Gate Check

| Gate | Result |
| --- | --- |
| Scoped web tests | PASS — original 35/35; final corrected Start/Active re-run 25/25. |
| Full web unit | PASS — 75/75, 0 skipped. |
| Web strict check | PASS. |
| API strict check | PASS. |
| `docker compose build` | PASS — API, migrate, and fresh web image built. |
| Android assembly | Not runnable locally: host has no JDK/`JAVA_HOME`. Public APK inspection supplies release evidence but does not replace this omitted local gate. |
| Diff hygiene | `git diff --check 9cdc5b9..5095794` PASS; scoped production changes are surgical and match existing patterns. |

No skip/disable mechanism or weakened assertion was found. The earlier native movement-start fixture was replaced because T35 intentionally changes the native lifecycle to create the trip before Waze; the current suite adds permission and active-page ordering coverage.

## Discrimination Sensor

All mutations ran in detached scratch worktree `/tmp/transito-t35-verify.zQzWCA`; the implementation tree was not mutated.

| Mutation | Fault | Result |
| --- | --- | --- |
| M1 | Bypass notification request/denial and always return `granted`. | **KILLED** — provider conjunction test failed. |
| M2 (before `b29ac87`) | Remove `storeActiveDestination(trip.tripId, destination)` from native start. | **SURVIVED** — drove the test correction. |
| M3 | Launch Waze before starting the foreground watch. | **KILLED** — active-page invocation-order assertion failed (`expected 4 to be less than 3`). |
| M4 (`b29ac87` re-verification) | Remove `storeActiveDestination(trip.tripId, destination)` from native start. | **KILLED** — exact stored destination assertion failed at `StartTripPage.test.tsx:191`. |
| M5 (`b29ac87` re-verification) | Replace the native notification-denial recovery copy with the generic location copy. | **KILLED** — exact actionable-copy assertion failed at `StartTripPage.test.tsx:211`. |

**Sensor depth**: lightweight correction cycle, 5 behavior-level attempts total.
**Final result**: all current high-risk behaviors discriminated; formerly surviving M2 is killed by M4 — **PASS**.

## Public APK and Production Evidence

| Check | Result |
| --- | --- |
| URL | `https://diario-estrada.187-77-247-211.sslip.io/diario-de-estrada-1.1-debug.apk?build=5095794` — HTTP 200, 5,088,409 bytes, ZIP integrity PASS. |
| SHA-256 | `d5e40dccb5faf7017beed76f33e75b1684c1b0c795b3d258053df368e5ca6cdf`; exact public-download and running web-container match. This supersedes the requested `e42aa65` checksum because `5095794` is the final route-state correction. |
| Package/version | `br.com.diariodeestrada.app`, `versionCode=2`, `versionName=1.1`, target/compile SDK 35. |
| Permissions/service | `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`; `BackgroundGeolocationService` packaged with location foreground-service type. |
| Native capabilities | App Launcher, Geolocation, Background Geolocation, native `CapacitorHttp`, and custom `NotificationPermission` class are packaged. |
| Endpoint | Embedded `https://diario-estrada.187-77-247-211.sslip.io/api/v1`. |
| Runtime | Public `/health/live` and `/health/ready` return HTTP 200; remote db/API/web containers are healthy and only proxy publishes 443. |

## Ranked Gaps

None. The local host still lacks a JDK for a redundant Android assembly, but the remote 168-task Android build and byte-for-byte inspected public APK provide the native artifact evidence.

## Code Quality

The implementation and test correction are minimal, surgical, in-scope, and match project patterns. Runtime behavior is present in source and in the final public artifact; every scoped outcome now has exact evidence and a discriminating assertion.

## Lessons

The earlier surviving-mutant signal was resolved in the same correction cycle. No lesson file was changed because this verifier was explicitly authorized to overwrite only `validation.md`.

## Summary

**Overall**: **READY — PASS**. The final APK remains current and structurally correct, all available gates pass, the native denial path is asserted exactly, and removal of the persisted destination bridge is now killed by the corrected test.
