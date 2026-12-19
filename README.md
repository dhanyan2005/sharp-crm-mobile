# SHARP-CRM Mobile (`com.mobile`)

React Native mobile CRM post-sales ticketing application developed for SHARP Software Development India.

## Key Features & Architecture
- **Offline Storage:** Local SQLite persistence via `@op-engineering/op-sqlite` (`sharp_crm.db`, `kv_store` table) in `sqliteStorage.ts`, wired in `App.tsx`.
- **Notifications:** Local/push alert handling via `@notifee/react-native` (`sharp_crm_alerts` channel).
- **Connectivity:** Network state monitoring via `@react-native-community/netinfo`.
- **QA & Verification Reports:** Stored in [`qa-reports/`](./qa-reports):
  - `01_Mobile_Login_and_Offline_Test_Cases.csv`
  - `02_Notification_Verification_Report.csv`
  - `03_Test_Execution_Run_Report.csv`
  - `04_Bug_and_Fix_Log.csv`

## Local Setup (Windows / PowerShell)
1. Install dependencies: `npm install`
2. Place `android/app/google-services.json` locally (excluded from Git via `.gitignore`).
3. Start Metro: `npm start`
4. Run Android debug build: `npm run android`

## Release Build Notes (AGP 9.2.1 / OneDrive)
- Targets Android `minSdkVersion = 24`.
- If IPv6 causes Gradle download stalls on Windows, set `$env:JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true"`.
- `extractReleaseNativeSymbolTables` and `compileReleaseArtProfile` are configured in `android/app/build.gradle` to avoid OneDrive file-locking issues during release builds.
- The signed release artifact (`SHARP-CRM-release.apk`, `46.3 MB`) is not tracked in Git; share it via GitHub Releases or direct handoff.
