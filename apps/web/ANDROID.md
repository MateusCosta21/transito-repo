# Android boundary

The Android shell packages the production Vite output from `dist`. Run
`npm run cap:sync -w @trip/web` after every web build that must be copied into
the native project.

The MVP requests `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` only.
Tracking is foreground-only: the application does not declare
`ACCESS_BACKGROUND_LOCATION`, a foreground service, or a background worker.
Continuous tracking after the app is backgrounded requires a separate product
and privacy review, explicit runtime disclosure/consent, Android foreground
service implementation and notification, battery-policy testing, and store
policy review.

Native builds must point `VITE_API_BASE_URL` at an HTTPS endpoint reachable by
the device. `localhost` inside Android is the device itself, not the development
machine. No API credentials or database secrets belong in the web bundle or in
the Android project.
