# Project identity

This repository is **خيراً رأيت / Khayran Raayt** (`mmloo77-lang/khayran-raayt`).
The existing App Store Connect app is `khairaright`, Apple ID `6844977919`, bundle
identifier `app.tastekin.beta`. Preserve these identifiers. Keep app files,
backend data, signing configuration and release records scoped to this project.

# Build and delivery

The iPhone app is native SwiftUI/WebKit under `ios/`; it is not an Expo app.
Use Xcode Cloud for signed archives and TestFlight delivery. GitHub Actions only
checks the backend and compiles an unsigned simulator app. Passing that check is
not proof of signing, upload, TestFlight availability or physical-device testing.

Apple manages Xcode Cloud signing. Never commit or request plaintext Apple
passwords, `.p8`, `.p12`, or provisioning profiles. `ios/Build.generated.xcconfig`
is generated from Xcode Cloud's selected product/team and the app's own healthy
public backend. Do not substitute another app's backend or signing identity.

The backend requires Node.js 24 and persistent SQLite storage. `APP_BACKEND_HOST`
must be a public HTTPS hostname accessible to testers; a private development
preview is not a deployed tester backend.

Run before saying a change is ready:

- `python3 -m unittest discover -s tests -p 'test_*.py'`
- `node --test tests/backend-health.test.mjs`
- `node --check` on changed JavaScript files
- The macOS `native` workflow check for changes to the Xcode project or Swift

Keep the first Xcode Cloud build number above the latest build already uploaded
to the existing App Store Connect app. Public release and App Review submission
are separate from building an internal TestFlight candidate.
