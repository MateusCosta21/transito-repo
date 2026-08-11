# MVP de Registro de Viagens — Destination Address UX Validation

**Date**: 2026-08-10
**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Diff range**: `ff192b9..b940eb8`
**Verifier**: fresh independent correction sub-agent (author != verifier)
**Verdict**: **PASS**

## Scope and Task Completion

This fresh pass verifies the destination-address correction at `b940eb8`: the start form no longer asks drivers for destination coordinates, label-only destinations survive persistence and read-back, coordinate destinations remain compatible, and Waze navigation uses textual search without changing trip state. The verifier changed no implementation or tests; only this report was replaced.

| Correction area                        | Status | Notes                                                                                                                                      |
| -------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| T18 start-trip destination UX          | PASS   | One required, labeled place/address field; no destination latitude/longitude controls; exact trimmed label-only request.                   |
| Shared contract and PostgreSQL mapping | PASS   | Label-only, complete coordinate pair, and label+coordinates validate; label-only rows retain null geography and map back with their label. |
| T22 Waze integration                   | PASS   | Exact `q` URL for labels, `ll` only for coordinate-only fallback, and no finish/state-changing side effect.                                |
| T24 full-stack acceptance              | PASS   | Rebuilt Compose stack passes all five Pixel 7 Playwright scenarios, including exact request/URL and active-state assertions.               |

All T1–T25 tasks remain marked complete. The correction updates the outcomes of T18/TRIP-11 without reopening an implementation task.

## Spec-Anchored Address/Waze Acceptance

| Criterion                                                   | Spec-defined outcome                                                                                                                              | `file:line` + exact assertion evidence                                                                                                                                                                                                                                                                                                                                                                                                            | Result |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| No manual destination coordinate controls                   | The start UI exposes no destination latitude or longitude control.                                                                                | `apps/web/src/pages/StartTripPage.test.tsx:84-89` — exact start payload followed by `queryByLabelText(/Latitude do destino/i)` and `queryByLabelText(/Longitude do destino/i)` both `not.toBeInTheDocument()`; lines 137-145 additionally prove the page contains no latitude/longitude text.                                                                                                                                                     | PASS   |
| One required accessible address/place field                 | Exactly one user-facing field is labeled “Para onde você vai?”, is required, and blocks an empty submission.                                      | `apps/web/src/pages/StartTripPage.test.tsx:137-145` — `getByLabelText('Para onde você vai?')` proves accessible labeling, technical-coordinate text is absent, and empty submit leaves `startTrip` uncalled. Production `apps/web/src/pages/StartTripPage.tsx:75-84` contains the sole `<input>`, nested label, `required`, and `street-address` autocomplete. Playwright locates it by label at `tests/browser/trip-mobile-flow.spec.ts:39`.     | PASS   |
| Trimmed label-only destination request                      | Leading/trailing whitespace is removed and the request destination is exactly `{ label }`, with no coordinates.                                   | `apps/web/src/pages/StartTripPage.test.tsx:69-87` — enters `'  Praia do Futuro, Fortaleza - CE  '` and asserts `startTrip` was called with exact `destination: { label: 'Praia do Futuro, Fortaleza - CE' }`; `tests/browser/trip-mobile-flow.spec.ts:47-53` asserts the real POST body has that exact label-only object.                                                                                                                         | PASS   |
| Label-only persistence and round trip                       | The label is stored, the PostGIS destination geography is null, and later history/detail presentation receives the persisted label.               | `apps/api/test/integration/trip-routes.test.ts:78-99` — POST is `201` and direct SQL result equals `{ destination_label: destination.label, destination_is_null: true }`; `tests/browser/trip-mobile-flow.spec.ts:65-101` finishes, reloads persisted history, finds the link named for “Praia do Futuro”, and reopens the same trip. Production mapping is `apps/api/src/infrastructure/repositories/postgres-trip-repository.ts:70-93,143-172`. | PASS   |
| Coordinate destination compatibility                        | Existing destinations with complete coordinates continue to validate/start; incomplete coordinate pairs remain invalid.                           | `apps/api/test/unit/shared-contracts.test.ts:55-61` — exact label+coordinate object round-trips and incomplete latitude-only input is rejected; `apps/api/test/integration/trip-routes.test.ts:49-70` starts a trip with label+coordinates and receives exact `201`/`ACTIVE` state.                                                                                                                                                               | PASS   |
| Exact official Waze URL, label first and `ll` fallback only | A label generates `https://waze.com/ul?q=...&navigate=yes&utm_source=...`; a coordinate-only legacy destination generates the exact `ll` variant. | `apps/web/src/features/trips/waze.test.ts:5-15` — exact full-string equality for both `q=Praia+do+Futuro%2C+Fortaleza+-+CE` and `ll=-3.719%2C-38.468`; the rebuilt browser assertion repeats the exact `q` URL at `tests/browser/trip-mobile-flow.spec.ts:147-159`. The official Waze documentation confirms `/ul`, `q`, `ll`, `navigate=yes`, URL encoding, and recommends `utm_source`: `https://developers.google.com/waze/deeplinks`.         | PASS   |
| Opening Waze leaves the trip active                         | Waze opens externally; no finish call occurs and the persisted trip remains `ACTIVE`.                                                             | `apps/web/src/pages/ActiveTripPage.test.tsx:192-204` — exact opener payload, `finishTrip.not.toHaveBeenCalled()`, and active heading remains visible; `tests/browser/trip-mobile-flow.spec.ts:140-166` opens the popup, asserts the exact URL, then asserts API response `{ tripId, status: 'ACTIVE' }`.                                                                                                                                          | PASS   |

**Spec-anchored status**: **7/7 correction outcomes match their exact spec-defined values; 0 failed ACs; 0 spec-precision gaps.**

## Edge and Conjunction Checks

| Check                                        | Evidence                                                                                                                                                                        | Result |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Whitespace-only/empty destination            | `apps/api/test/unit/shared-contracts.test.ts:55-61` rejects `{}` and whitespace-only labels; `StartTripPage.test.tsx:137-145` proves empty UI submission does not call the API. | PASS   |
| Incomplete legacy coordinates                | `shared-contracts.test.ts:55-61` rejects latitude without longitude; `packages/shared/src/contracts.ts:47-60` enforces the coordinate-pair conjunction.                         | PASS   |
| Label precedence over coordinates            | `apps/web/src/features/trips/waze.ts:5-13` chooses `q` whenever a label exists and reaches `ll` only in the coordinate-only branch; exact label and fallback tests both pass.   | PASS   |
| Label-only geography privacy/model integrity | Direct PostGIS assertion proves `destination IS NULL` while the label is retained (`trip-routes.test.ts:87-99`).                                                                | PASS   |
| Waze isolation from tracking                 | Unit/component and real API-backed browser assertions jointly prove no finish side effect and persisted `ACTIVE` state.                                                         | PASS   |

## Gate Results

| Command                                                                                                | Result                                                                                                    |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `npm run format:check`                                                                                 | PASS, exit 0; all matched files use Prettier style.                                                       |
| `npm run check`                                                                                        | PASS, exit 0; strict TypeScript and ESLint pass for API, web, and shared workspaces.                      |
| `npm run build`                                                                                        | PASS, exit 0; API/shared TypeScript and the web production Vite build complete successfully.              |
| `git diff --check`                                                                                     | PASS, exit 0.                                                                                             |
| `npm audit --json`                                                                                     | PASS, exit 0; 0 vulnerabilities across 456 dependencies (0 info/low/moderate/high/critical).              |
| `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npm run test:all -w @trip/api` | PASS; 28/28 unit plus 37/37 PostGIS integration = 65/65, 0 skipped.                                       |
| `npm run test:unit -w @trip/web`                                                                       | PASS; 58/58 unit/component tests, 0 skipped.                                                              |
| `POSTGRES_PASSWORD=local-test docker compose up -d --build --wait db migrate api web`                  | PASS; images rebuilt from `b940eb8`, migration exited successfully, and db/API/web reached healthy state. |
| `POSTGRES_PASSWORD=local-test docker compose run --rm e2e npm run test:e2e`                            | PASS; 5/5 Pixel 7 Playwright scenarios, 0 skipped.                                                        |

**Current automated count**: 128 passing checks (65 API + 58 web + 5 browser), 0 failed, 0 skipped.

**Before correction (`ff192b9`)**: 124 passing checks (62 API + 57 web + 5 browser).

**Delta**: +4 tests; no test deletion, skip, or weakened acceptance assertion found.

## Discrimination Sensor

All mutations ran in a detached scratch worktree at `b940eb8`; the persistence mutation used a separately named Compose project, ports, network, and volume. The mutations and scratch resources were discarded, and the real working tree remained untouched.

| Mutation | Scratch target                                                            | Behavior fault                                                                                                                                    | Target result                                                                                                                                                         | Killed?       |
| -------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| M1       | `apps/web/src/pages/StartTripPage.tsx:42`                                 | Removed `.trim()`, sending surrounding spaces in the destination label.                                                                           | Targeted `StartTripPage.test.tsx` exited 1: exact payload assertion showed the untrimmed received label (1 failed, 6 passed).                                         | PASS — killed |
| M2       | `apps/web/src/features/trips/waze.ts:7`                                   | Changed label parameter from `q` to `ll`.                                                                                                         | Targeted `waze.test.ts` exited 1: exact URL and opener assertions failed (2 failed, 1 passed).                                                                        | PASS — killed |
| M3       | `apps/api/src/infrastructure/repositories/postgres-trip-repository.ts:73` | Restored the old mapping behavior that converts every null-geography destination to `null`, dropping its persisted label from API history/detail. | Isolated rebuilt-Compose Playwright history scenario exited 1 at `trip-mobile-flow.spec.ts:94-96`: the persisted “Abrir viagem para Praia do Futuro” link was absent. | PASS — killed |

**Sensor depth**: lightweight, three behavior-level mutations focused on the correction’s highest-risk UI, URL, and persistence/read-back branches.

**Result**: **3/3 killed; 0 survived — PASS.**

## Code Quality and Diff Review

| Principle                | Result                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minimum implementation   | PASS — one form field replaces three technical fields; existing shared schema/repository/Waze boundaries are extended without a new abstraction.                                               |
| Surgical changes         | PASS — changed production/tests/docs trace directly to address input, destination transport/persistence, history compatibility, Waze URL generation, and acceptance evidence.                  |
| No scope creep           | PASS — no geocoder, autocomplete provider, route ingestion, tracking delegation, or Android background behavior was added.                                                                     |
| Existing-pattern fit     | PASS — Zod contracts, repository row mapping, React Query mutation flow, local destination storage, and existing Vitest/Playwright patterns are retained.                                      |
| Payload/conjunction rule | PASS — exact destination object, SQL label/null geography pair, exact URL strings, no-finish call, and exact persisted `ACTIVE` state are asserted on values rather than call existence alone. |
| Per-layer coverage       | PASS — schema unit, React component, Waze unit, PostGIS integration, and real full-stack browser paths jointly cover happy, compatibility, invalid, persistence, and state-isolation outcomes. |
| Test ownership           | PASS — every new/changed test maps to TRIP-11, T18/T22/T24 done-when behavior, or the correction’s listed compatibility/validation edge cases.                                                 |
| Documented guidelines    | PASS — `.specs/features/trip-tracking-mvp/tasks.md` test matrix/gates and `tlc-spec-driven` evidence-or-zero/discrimination requirements followed.                                             |

## Traceability Note

The implementation and updated `spec.md` consistently make textual `q` the primary path and `ll` the coordinate-only fallback. One non-blocking documentation phrase remains stale: T22’s historical **Done when** line still says the Waze URL contains encoded `ll`. T18, the spec, context, design, STATE decision AD-005, tests, production code, and execution log all state the corrected behavior. Recommended follow-up: revise T22 to say exact encoded `q` for labels plus `ll` only for coordinate-only compatibility. This does not create a functional AC failure or spec-precision gap because the authoritative spec is precise and all asserted outcomes match it.

## Requirement Traceability

| Requirement                        | Verification state                                                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| TRIP-11                            | Verified for label persistence, exact `q` Waze URL, coordinate-only `ll` fallback, and unchanged `ACTIVE` state. |
| TRIP-01 / T18                      | Verified for one accessible required address/place input and exact trimmed label-only start payload.             |
| TRIP-10                            | Verified for label-only persistence read-back through history and reopening the same detail.                     |
| TRIP-02 / repository compatibility | Verified for null geography with retained label and continued coordinate destination support.                    |
| Remaining TRIP-03–09, TRIP-12–15   | Prior independent validation remains applicable; full API/web/browser regression and build gates pass.           |

## Summary

**Overall**: **READY — PASS**

**Spec-anchored correction check**: 7/7 exact outcomes matched; 0 failed ACs; 0 precision gaps.

**Sensor**: 3/3 address/Waze/persistence mutations killed.

**Gate**: 128 passing checks, 0 failed, 0 skipped; formatting, strict checks, build, Compose health, and zero-vulnerability audit pass.

The correction at `b940eb8` fully satisfies the requested destination-address UX and Waze behavior without weakening coordinate compatibility or allowing Waze to end/control the trip. No lesson was recorded because validation is functionally clean: no surviving mutant, failed/uncovered AC, spec-precision gap, gate failure, or `SPEC_DEVIATION` signal exists.
