# Driver App (`DriverClient`) — Production Workflow & Architecture Specification

> **Repository**: `driver-app-native` (`DriverClient` / T2drive / VDrive)  
> **Platform**: React Native `0.81.4` (Android & iOS), React `19.1.0`, TypeScript `~5.6.3`  
> **Monetization Model**: **10x Prepaid Ride-Value Recharge Wallet** (replaces time-bound recurring subscription plans)  
> **Scope**: End-to-end A-to-Z functional workflows, navigation state machines, onboarding & KYC pipelines, real-time Socket.IO & FCM integrations, native services, Ride-Value Wallet & Razorpay contracts, and production-readiness audit derived directly from the codebase.

---

## Table of Contents

1. [System Architecture & Runtime Hierarchy](#1-system-architecture--runtime-hierarchy)
2. [App Bootstrap, Auth Rehydration & Navigation State Machine](#2-app-bootstrap-auth-rehydration--navigation-state-machine)
3. [End-to-End Driver Onboarding & Verification Workflow](#3-end-to-end-driver-onboarding--verification-workflow)
4. [Driver Availability, Online/Offline & Ride Dispatch Workflow](#4-driver-availability-onlineoffline--ride-dispatch-workflow)
5. [Live Ride & Round-Trip Execution Lifecycle](#5-live-ride--round-trip-execution-lifecycle)
6. [Scheduled Rides Workflow](#6-scheduled-rides-workflow)
7. [Real-Time Networking, Background Services & Notifications](#7-real-time-networking-background-services--notifications)
8. [Ride-Value Wallet (10x Recharge), Cash Wallet, Earnings & Performance Workflows](#8-ride-value-wallet-10x-recharge-cash-wallet-earnings--performance-workflows)
9. [Profile, Support, SOS Emergency, Localization & Theme](#9-profile-support-sos-emergency-localization--theme)
10. [API & Socket Contract Reference + Production Readiness Audit](#10-api--socket-contract-reference--production-readiness-audit)

---

## 1. System Architecture & Runtime Hierarchy

### 1.1 Core Technology Stack
| Layer | Technology / Library | Source Reference |
|---|---|---|
| **UI & Navigation** | React Navigation v7 (`stack`, `bottom-tabs`), Reanimated `4.2.2`, `@gorhom/bottom-sheet` | [App.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/App.tsx), [RootNavigation.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/RootNavigation.tsx) |
| **State & Persistence** | Redux Toolkit, RTK Query (`driverApi`, `userApi`), `redux-persist` (`AsyncStorage`), `react-native-keychain` | [store.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/redux/store.ts), [storage.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/utils/storage.ts) |
| **Real-Time & Push** | `socket.io-client`, `@react-native-firebase/messaging`, `@notifee/react-native`, native `CustomNotificationModule` | [socketService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/socketService.ts), [notificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/notificationService.ts) |
| **Maps & Location** | `react-native-maps`, `react-native-maps-directions`, `react-native-geolocation-service`, `react-native-background-actions` | [useLocationTracker.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useLocationTracker.ts), [backgroundLocationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/backgroundLocationService.ts) |
| **Camera, KYC & Test** | `react-native-agora`, `react-native-vision-camera`, `react-native-vision-camera-face-detector`, `react-native-document-scanner-plugin`, native `DualCameraModule`, `react-native-tts` | [VideoKYCCallScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VideoKYCCallScreen.tsx), [DualCameraService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/DualCameraService.ts) |
| **Payments & Receipts** | `react-native-razorpay` (one-time 10x recharge orders & legacy wallet top-ups), `react-native-print` (PDF receipts & ride invoices) | [SubscriptionPlanScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SubscriptionPlanScreen.tsx), [RechargeSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RechargeSuccessScreen.tsx), [AddMoneyScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/AddMoneyScreen.tsx) |
| **Localization** | `i18next`, `react-i18next`, `moment` (`en`, `ta`, `hi`) | [i18n.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/i18n/i18n.ts), [ReduxLanguageSync.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/ReduxLanguageSync.tsx) |

### 1.2 Entry Point & Provider Tree
1. **[index.js](file:///Users/karthikeyan/t2drive/driver-app-native/index.js)**:
   - Imports `react-native-reanimated` and `react-native-gesture-handler` first.
   - Calls `setupBackgroundHandler()` at module top level so Firebase background/quit messages and Notifee call action buttons (`kyc_accept`, `kyc_decline`) are handled even when the React UI tree is unmounted.
   - Wraps `<App />` in `GestureHandlerRootView` -> `Provider` (`store`) -> `PersistGate`.
2. **[App.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/App.tsx)**:
   - Wraps the app in `ThemeProvider` and a `PersistGate` (rendering `AnimationWithImperativeApi` / `SplashScreen` until `rehydrated === true`).
   - Inside `AppContent`:
     - `<ReduxLanguageSync />` — syncs `userSlice.user.language` with `i18next` and `moment.locale`.
     - `<FCMInitializer />` — requests notification permissions, fetches and uploads the FCM token (`PATCH /api/drivers/:driverId/fcm-token`), and attaches foreground, token-refresh, and notification-open listeners.
     - `<SocketInitializer />` — connects `socketService.connect(driverId, 'DRIVER')` whenever `driverId && accessToken` are present (so Video KYC, document status, wallet updates, account blocks, and scheduled rides work even while offline) and disconnects on logout/unmount.
     - `<ConnectionStatus />` — displays socket reconnection banner.
     - `<NavigationContainer ref={navigationRef} onStateChange={...}>` — persists the latest route via `saveLastRoute(store.getState().userSlice.user, navState)` for crash/restart recovery.
     - Providers & global overlays: `BottomSheetModalProvider` -> `ToastProvider` -> `AlertProvider` -> `SocketProvider` -> `RootProvider` -> `<RootNavigation />`, `<VideoKycIncomingCallBanner />`, `<Toast />`, `<AlertModal />`.

### 1.3 Redux Store & Persistence (`src/redux/store.ts`)
- **Persisted Slices**:
  - `userSlice` (persisted via `redux-persist`, with `blacklist: ['isOnline', 'driverStatus']` so volatile online/trip status is never stale on cold start).
  - `ride` ([rideSlice.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/redux/rideSlice.ts)) and `chat` ([chatSlice.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/redux/chatSlice.ts)) whitelisted on root persist config.
  - `userApi` and `driverApi` RTK Query caches blacklisted from persistence.
- **Global Store Reset**: Dispatching `userSlice/clearUser` triggers `rootReducer` to pass `undefined` to `appReducer`, resetting every slice and RTK Query cache simultaneously.

### 1.4 Environment Configuration
Defined in [config.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/constant/config.ts) via `react-native-config` (`.env`):
- `API_URL`: Backend base URL (defaults to `http://10.0.2.2:1234` in `__DEV__`).
- `SOCKET_URL`: Socket.IO endpoint (`socketService` connects to `API_URL`).
- `GOOGLE_MAPS_API_KEY`: Used for Geocoding API and Maps SDK.
- `AGORA_APP_ID`: Video KYC Agora RTC app ID.
- `RAZORPAY_KEY_ID`: Razorpay checkout key used in 10x recharge orders (`RechargePlanScreen`) and legacy wallet top-ups (`AddMoneyScreen`).

---

## 2. App Bootstrap, Auth Rehydration & Navigation State Machine

### 2.1 Cold-Start Bootstrap Sequence (`useAuthBootstrap`)
Implemented in [useAuthBootstrap.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useAuthBootstrap.ts) and [onboardingNavigation.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/onboardingNavigation.ts):

```mermaid
flowchart TD
    A[App Launch / SplashScreen] --> B[Phase 1: Parallel Storage Read]
    B -->|Keychain ACCESS_TOKEN + REFRESH_TOKEN| C{Access Token Exists?}
    B -->|AsyncStorage DRIVER_ID, LAST_APP_ROUTE_V1, PENDING_DRIVING_TEST_COMPLETION, ONBOARDING_STAGE_GATE_V1| C
    C -- No --> D[dispatch clearUser -> AuthNavigation]
    C -- Yes --> E[dispatch setUser with tokens + driverId]
    E --> F{driverId Present?}
    F -- No --> G[GET /api/auth/me]
    G --> H[GET /api/drivers/:id]
    F -- Yes --> H
    H --> I{shouldCheckBackendStages?}
    I -- Yes --> I2[GET /drivers/onboarding-status + /kyc/video/status]
    I -- No --> J[resolveProfileOnboardingState + normalizeProfile]
    I2 --> J
    J --> K[Phase 3: GET /api/trips/active?driver_id=...]
    K --> L{Active Trip Found?}
    L -- Yes --> M[setCurrentRide]
    L -- No --> N[Verify Local Scheduled / Recent Ride via GET /api/trips/bytripid/:id]
    M --> O[isBootstrapping = false]
    N --> O
```

- **Timing Guards**:
  - Minimum splash duration: `500ms`.
  - Profile hydration safety timeout: `10s` (prevents infinite splash on slow/unreachable backend).
  - Active trip hydration safety timeout: `15s`.
  - Cold-start completion lock (`initialBootstrapDoneRef`): once cold-start finishes, `isBootstrapping` never reverts to `true` at runtime.
- **Anti-Skip Onboarding Guard (`resolveProfileOnboardingState` & `syncAuthoritativeDriverProfile`)**:
  - Implemented in [onboardingNavigation.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/onboardingNavigation.ts) and [profileSync.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/profileSync.ts).
  - Cross-checks `/drivers/onboarding-status/:driverId`, `/kyc/video/status/:driverId`, `areRequiredDocumentsVerified()`, and local `ONBOARDING_STAGE_GATE_V1` (`docsVerified`, `kycVerified`, `drivingTestCompleted`, `finalApproved`) so premature backend flags (e.g., `ACTIVE` or `onboarding_completed: true` right after document verification) cannot skip Video KYC or the Driving Test.
  - Drivers with `total_trips > 0` (legacy veterans) or `localGate.finalApproved === true` bypass stage cross-checking.
- **Profile Normalization (`normalizeProfile`)**:
  - Converts backend `documents` array into `Record<docType, { status, preview, rejection_reason }>`.
  - Resolves `profile_picture` (falling back to `profile_selfie` document preview).
  - Preserves locally chosen `language`.
  - Resolves `onboarding_status` (defaults to `'PHONE_VERIFIED'`; upgrades `'ADDRESS_COMPLETED'` to `'DOCS_UPLOADING'` if any document exists).

### 2.2 Token Refresh & Session Security (`baseQueryWithReauth`)
Implemented in [baseQueryWithReauth.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/baseQueryWithReauth.ts) and [logoutHelper.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/utils/logoutHelper.ts):
- Every RTK Query call attaches `Authorization: Bearer <accessToken>`.
- On HTTP `401`:
  - **Expired Access Token** (`code === 'TOKEN_EXPIRED'` or `shouldRefresh === true`):
    - Acquires a module-level mutex (`refreshPromise`) so concurrent failed calls share one refresh request.
    - Calls `POST /api/auth/refresh-token` with `{ refreshToken, device_id }` (up to `3` retries with exponential backoff `1s`, `2s` on transient errors).
    - On success: saves new `accessToken` to Keychain, updates Redux `userSlice`, and replays the original request.
    - On `401`/`403` from refresh or exhausted retries: executes `logoutUser(dispatch)`.
  - **Forced / Multi-Device Logout** (`code === 'FORCE_LOGOUT'` or `'SESSION_EXPIRED'`):
    - Displays `"Your account was logged in from another device."` alert and executes `logoutUser(dispatch)`.
- **`logoutUser(dispatch)`**:
  1. Resets `driverApi` and `userApi` RTK Query caches.
  2. Dispatches `clearUser()` (which resets the entire Redux store in [store.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/redux/store.ts)).
  3. Clears Keychain (`ACCESS_TOKEN`, `REFRESH_TOKEN`) and AsyncStorage (`DRIVER_ID`, `persist:root`, `persist:userSlice`, etc.).
  4. Purges `persistor`.

### 2.3 Root Navigation Priority & Route Recovery (`RootNavigation`)
Implemented in [RootNavigation.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/RootNavigation.tsx) and [onboardingNavigation.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/onboardingNavigation.ts):

| Priority | Guard Condition | Target Screen / Stack |
|---|---|---|
| **0. Unauthenticated** | `!user?.accessToken` | `AuthNavigation` (`WelcomeScreen` initial) |
| **1. Account Status** | `user.status === 'blocked' \|\| 'suspended'` | `BlockedScreen` (gesture disabled) |
| **2. Active Trip Recovery** | `currentRide` exists (non-terminal) | Maps `trip_status`:<br>• `ARRIVING`, `ARRIVED`, or (`ACCEPTED` && `!isScheduled`) → `PickupMapScreen`<br>• `VERIFICATION_PENDING` → `VehicleVerificationScreen`<br>• `LIVE`, `STARTED`, `ON_TRIP` → `ReturnTripMapScreen` (if round-trip & first leg finished) else `DropMapScreen`<br>• `WAITING`, `DAY_HALT` → `WaitingScreen`<br>• `RETURN_STARTED` → `ReturnTripMapScreen`<br>• `DESTINATION_REACHED`, `RETURN_REACHED` → `PaymentCollectionScreen` |
| **3. Onboarding / Saved Route** | No active trip | `getRestoredRoutes(user, savedRoute, { hasPendingDrivingTestCompletion })` restores `[stageRoot]` or `[stageRoot, validSavedSubScreen]` via `navigationRef.reset` if `driverId` and `stageKey` match |
| **4. Runtime Stage Guard** | `!isBootstrapping && isAuthenticated && !currentRide` | Redirects if user lands on an `ONBOARDING_ONLY_SCREEN` after `isOnboardingCompleted(user)` (→ `DashboardScreen`) or on a screen disallowed for their current `onboarding_status` |

- **Non-Restorable Screens (`NON_RESTORABLE_SCREENS`)**: `AuthNavigation`, `WelcomeScreen`, `OTPScreen`, `SmartSelfieScreen`, `BlockedScreen`, `NavigationScreen`, `PaymentFailedScreen`, `WalletSuccessScreen`, `RechargeSuccessScreen`, and all 7 trip screens (`PickupMapScreen`, `PickupOTPScreen`, `VehicleVerificationScreen`, `DropMapScreen`, `WaitingScreen`, `ReturnTripMapScreen`, `PaymentCollectionScreen`).
- **Restorable Active Screens (`ACTIVE` stage)**: `DashboardScreen` (including nested tab `Home`, `Requests`, `Earnings`, `Profile`), `RechargePlanScreen`, `RideWalletScreen`, `WalletScreen`, `AddMoneyScreen`, `TransactionHistoryScreen`, `TransactionDetailScreen`, `WalletPinSetupScreen`, `ScheduledRides`, `ScheduledRideDetailsScreen`, `EarningsScreen`, `EarningsTransactionsScreen`, `RideActivityScreen`, `RideDetailScreen`, `DriverPerformanceScreen`, `ProfileDetailsScreen`, `ProfileDocumentsScreen`, `ProfileSettingsScreen`, `SosContactsScreen`, `ReferEarnScreen`, `ChatScreen`, and all Support screens.

---

## 3. End-to-End Driver Onboarding & Verification Workflow

### 3.1 Onboarding State Machine

```mermaid
stateDiagram-v2
    [*] --> UNAUTHENTICATED: No accessToken
    UNAUTHENTICATED --> PHONE_VERIFIED: OTP Verified (WelcomeScreen -> OTPScreen)
    PHONE_VERIFIED --> PROFILE_COMPLETED: PATCH /drivers/:id (PersonalDetails)
    PROFILE_COMPLETED --> ADDRESS_COMPLETED: PATCH /drivers/:id (AddressDetails)
    ADDRESS_COMPLETED --> DOCS_UPLOADING: Onboarding Carousel -> DocumentScreen / Doc Upload
    DOCS_UPLOADING --> DOCS_SUBMITTED: POST /drivers/documents/submit/:id
    DOCS_SUBMITTED --> DOCS_REJECTED: Admin/OCR Rejects (10s Poll / Socket)
    DOCS_REJECTED --> DOCS_SUBMITTED: Re-upload & Resubmit
    DOCS_SUBMITTED --> DOCUMENTS_VERIFIED: Admin Approves (VerificationSuccessScreen)
    DOCUMENTS_VERIFIED --> VIDEO_KYC_WAITING: Start Video KYC (VideoKYCWaitingScreen)
    VIDEO_KYC_WAITING --> VIDEO_KYC_RETRYING: 60s Timeout -> Auto-Retry (Attempt 2)
    VIDEO_KYC_RETRYING --> VIDEO_KYC_PENDING_SCHEDULING: 60s Timeout -> Schedule Choice
    VIDEO_KYC_PENDING_SCHEDULING --> VIDEO_KYC_SCHEDULED: Admin Assigns Slot
    VIDEO_KYC_SCHEDULED --> VIDEO_KYC_WAITING: Join within 5m before startTime
    VIDEO_KYC_WAITING --> VIDEO_KYC_IN_PROGRESS: Socket KYC_CALL_ACCEPTED / Admin Outbound Call
    VIDEO_KYC_IN_PROGRESS --> DOCS_REJECTED: Socket KYC_RESULT = REJECTED
    VIDEO_KYC_IN_PROGRESS --> KYC_VERIFIED: Socket KYC_RESULT = APPROVED
    KYC_VERIFIED --> DRIVING_TEST_IN_PROGRESS: Intro -> Device Check -> LiveDrivingTestScreen
    DRIVING_TEST_IN_PROGRESS --> DRIVING_TEST_PENDING_APPROVAL: Videos Uploaded & Completed
    DRIVING_TEST_IN_PROGRESS --> DRIVING_TEST_RETEST_REQUIRED: Auto-Verdict = RETEST_REQUIRED
    DRIVING_TEST_RETEST_REQUIRED --> DRIVING_TEST_IN_PROGRESS: Retake Driving Test
    DRIVING_TEST_PENDING_APPROVAL --> ACTIVE: Admin Approves (15s Poll -> OnboardingFinalStatusScreen)
    ACTIVE --> [*]: DashboardScreen (DriverTabs) or RechargePlanScreen
```

### 3.2 Phase 1: Authentication & OTP
1. **Welcome & Phone Input ([WelcomeScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/WelcomeScreen.tsx))**:
   - Clears stale Redux state (`clearUser()`) and resolves `device_id` via `DeviceInfo.getUniqueId()`.
   - On Android, invokes `PhoneNumberHintModule.requestPhoneNumberHint()` ([phoneHint.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/phoneHint.ts)) after `350ms` for 1-tap SIM number autofill.
   - Validates 10-digit Indian mobile (`/^[6-9]\d{9}$/`), Terms & Privacy acceptance, and optional referral code (`POST /api/drivers/referral/apply`).
   - Calls `POST /api/auth/request-otp` (`{ phone_number, role: 'driver', device_id, allow_new_device: true }`) and navigates to `OTPScreen`.
2. **OTP Verification ([OTPScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/OTPScreen.tsx))**:
   - Auto-submits when 6 digits are entered (unless locked or already processing).
   - Calls `POST /api/auth/verify-otp`.
   - Saves `accessToken` and `refreshToken` to Keychain and `driverId` to AsyncStorage; after `900ms` success animation, dispatches `setUser(...)` which switches `RootNavigation` from unauthenticated to authenticated stack.
   - **Resend & Lockout**: `30s` resend cooldown; detects `'locked' | 'too many failed' | 'try again after'` errors to enter lockout UI.

### 3.3 Phase 2: Personal Details, Address & Intro Carousel
1. **Personal Details ([PersonalDetails.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/PersonalDetails.tsx))**:
   - Validates `first_name`, `last_name` (alpha, 2–50 chars), `date_of_birth` (age >= 18), `gender`, optional `email`, optional `alternate_contact` (must differ from primary mobile).
   - Submits `PATCH /api/drivers/${driverId}` → advances `onboarding_status` to `PROFILE_COMPLETED` → navigates to `AddressDetails`.
2. **Address Details ([AddressDetails.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/AddressDetails.tsx))**:
   - Supports GPS autofill (`useLocation().getCurrentLocation()` + Google Geocoding API) and local city/district/state autocomplete (`ALL_CITIES`, `ALL_DISTRICTS`, `ALL_STATES`), plus 6-digit `pincode`.
   - Submits `PATCH /api/drivers/${driverId}` → advances to `ADDRESS_COMPLETED` → resets stack to `Onboarding` (`{ showCongrats: true }`).
3. **Onboarding Carousel ([Onboarding.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Onboarding/Onboarding.tsx))**:
   - 6-page carousel (`Page1`–`Page6`, `8000ms` auto-advance), hardware back disabled, Help button → `HelpCenterScreen` / `OnboardingSosScreen`.
   - When `showCongrats` is true, presents `"Registration Finished!"` modal with `"Start Verification"` CTA → `DocumentScreen`.

### 3.4 Phase 3: Document Capture, S3 Upload & OCR Verification
1. **Document Checklist ([DocumentScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/DocumentScreen.tsx))**:
   - Required: `Profile_Selfie` (front), `Driving_License` (front & back), `Pan_Card` (front), `Aadhar_Card` (front & back). Optional: `Police_Verification` (front).
   - Loads status via `GET /api/drivers/documents/driver/${driverId}`.
   - Once all required docs are uploaded, `"Submit Documents"` calls `POST /api/drivers/documents/submit/${driverId}` → sets `DOCS_SUBMITTED`.
   - **Waiting / Rejection Loop**: Renders `WaitingForApprovalModal` when `DOCS_SUBMITTED` or `DOCS_REJECTED`. Polls `syncAuthoritativeDriverProfile` (`GET /api/drivers/me` + stage cross-check) and document status every `10s` while `DOCS_SUBMITTED`. On `DOCS_REJECTED`, lists per-document rejection reasons and lets the driver tap `"Re-upload Documents"` to fix specific items.
2. **Document Upload & Face-Validated Selfie ([DocumentUploadScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/DocumentUploadScreen.tsx), [SmartSelfieScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/SmartSelfieScreen.tsx))**:
   - `Profile_Selfie` opens modal `SmartSelfieScreen` (`react-native-vision-camera` + `react-native-vision-camera-face-detector`): validates 1 face, `|yawAngle| <= 15`, `|pitchAngle| <= 15`, auto-captures after 15 stable frames (~0.5s).
   - Other documents use `react-native-document-scanner-plugin` (camera) or `react-native-image-crop-picker` (gallery), plus regex validation for DL, PAN, and Aadhaar numbers.
   - **3-Stage Upload Pipeline**:
     1. Local file size check (`50KB <= size <= 10MB`).
     2. `POST /api/drivers/documents/upload-url/${driverId}` → XHR `PUT` binary image to S3.
     3. `POST /api/drivers/documents/save/${driverId}` (triggers backend OCR/verification).
   - OCR error codes (`BLURRY`, `WRONG_DOCUMENT`, `EXPIRED`, `INSUFFICIENT_TEXT`) clear the local/S3 preview and force re-capture.

### 3.5 Phase 4: Live Video KYC Verification
1. **Documents Verified Transition ([VerificationSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VerificationSuccessScreen.tsx))**:
   - Displays verified documents summary; CTA routes to `VideoKYCWaitingScreen` (or `DrivingTestIntroScreen` if KYC is already verified).
2. **Driver-Initiated Queue & Scheduling ([VideoKYCWaitingScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VideoKYCWaitingScreen.tsx))**:
   - Requires camera + mic permissions.
   - Polls `GET /api/kyc/video/status/${driverId}` alongside socket listeners (`KYC_QUEUE_UPDATE`, `KYC_CALL_ACCEPTED`, `KYC_APPOINTMENT_SCHEDULED`).
   - **5-Phase Waiting Machine**:
     - `INITIAL_WAIT` (60s Attempt 1): Calls `POST /api/kyc/video/request/${driverId}` + emits `KYC_REQUEST_VIDEO`.
     - `AUTO_RETRY` (60s Attempt 2): Auto-triggered at `00:00` via `POST /api/kyc/video/retry/${sessionId}` + `KYC_REQUEST_RETRY`.
     - `DECISION_CHOICE`: Shown if Attempt 2 expires; driver selects **Schedule Video KYC** or **Retry Live Call**.
     - `PENDING_SCHEDULING`: Calls `POST /api/kyc/video/timeout-to-schedule/${sessionId}`.
     - `SCHEDULED`: Displays assigned slot; Join button unlocks from `5 min` before `startTime` until `endTime`.
   - Back press offers cancellation (`POST /api/kyc/video/cancel/${sessionId}`), reverting status to `DOCUMENTS_VERIFIED`.
3. **Admin-Initiated Outbound Incoming Call ([VideoKycIncomingCallBanner.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Components/VideoKycIncomingCallBanner.tsx), [notificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/notificationService.ts))**:
   - Mounted globally inside `App.tsx` so admins can initiate an outbound Video KYC call to the driver at any point after documents are verified.
   - Triggered via socket (`DRIVER_INCOMING_VIDEO_KYC`), FCM (`VIDEO_KYC_INCOMING_CALL` → Notifee `video_kyc_calls_v2` heads-up/full-screen notification with Accept/Decline actions), or cold-start `RINGING` status check (`GET /api/kyc/video/status/${driverId}`).
   - Rings (`incoming.mp3` loop + vibration) with a `45s` countdown (`DEFAULT_TIMEOUT_SEC`).
   - **Accept**: Calls `POST /api/kyc/video/driver-accept/${sessionId}` → dispatches `VIDEO_KYC_IN_PROGRESS` → navigates to `VideoKYCCallScreen`.
   - **Decline**: Calls `POST /api/kyc/video/driver-decline/${sessionId}` (also supported headlessly when declined from the background notification tray).
4. **Live Agora Call ([VideoKYCCallScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VideoKYCCallScreen.tsx))**:
   - Cold-start restores active `IN_CALL` session via `GET /api/kyc/video/status/${driverId}`.
   - Joins Agora RTC channel (`ChannelProfileCommunication`, `ClientRoleBroadcaster`), emits `KYC_DRIVER_JOINED` (and `KYC_DRIVER_LEFT` on exit/unmount). Controls: flip camera, rear torch, mute mic, end call.
   - Listens to `KYC_ADMIN_PROMPT` (6s banner), `KYC_ADMIN_DISCONNECTED`, and `KYC_RESULT`:
     - `APPROVED` → persists `updateOnboardingGate(driverId, { kycVerified: true })` + updates `onboarding_status: 'KYC_VERIFIED'` → resets stack to `DrivingTestIntroScreen`.
     - `REJECTED` → updates `onboarding_status: 'DOCS_REJECTED'` → routes to `DocumentScreen`.

### 3.6 Phase 5: Guided Video Driving Test & Final Approval
1. **Intro & Consent ([DrivingTestIntroScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DrivingTestIntroScreen.tsx))**: Checks `GET /api/driving-test/eligibility/${driverId}` and requires driver consent checkbox before proceeding.
2. **Device Compatibility Check ([DeviceCompatibilityCheckScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DeviceCompatibilityCheckScreen.tsx))**:
   - Runs `DualCameraService.checkCompatibility()`: Front Camera, Rear Camera, GPS Enabled, and Storage `>= 800MB` are **blocking**; Concurrent Camera support and Battery (`>= 20%` or charging) are **warning-only**.
3. **Live Driving Test ([LiveDrivingTestScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/LiveDrivingTestScreen.tsx))**:
   - Fetches assigned route (`GET /api/driving-test/routes/assigned/${driverId}`) and calls `POST /api/driving-test/start` (caching `ACTIVE_DRIVING_TEST_SESSION` in AsyncStorage for crash recovery).
   - **Recording**: Android uses native `DualCameraModule` (simultaneous rear + front MP4 recording with draggable PiP `<DualCameraPreview />`); iOS records front camera via `react-native-vision-camera`.
   - **Telemetry & Voice**: `DrivingTelemetryService` watches GPS (`1m / 1s`), detects `HARSH_BRAKE` (`>= 15 km/h` drop in `0.5–2s` from `> 20 km/h`), `RAPID_ACCEL` (`>= +18 km/h`), `OVERSPEED` (`> limit + 6 km/h`), and `GPS_LOST`; batches flush every `5s` to `POST /api/driving-test/telemetry`. Traverses 6 checkpoints (`START`, `LEFT_TURN`, `TRAFFIC_SIGNAL`, `RIGHT_TURN`, `REVERSE_PARK`, `DESTINATION`) reporting `POST /api/driving-test/checkpoint` with `VoiceGuidanceService` prompts (`en` / `ta`).
   - On completion, saves `PENDING_DRIVING_TEST_COMPLETION` to AsyncStorage and navigates to `DrivingTestCompletionScreen`.
4. **Video Upload, Scoring & Final Status**:
   - [DrivingTestCompletionScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DrivingTestCompletionScreen.tsx): Uploads `REAR` and `FRONT` MP4s via `POST /api/driving-test/recordings/upload-url` → S3 `PUT` → `POST /api/driving-test/recordings/segment` (with per-track retry state and local file cleanup), calls `POST /api/driving-test/complete`, and updates `updateOnboardingGate(driverId, { drivingTestCompleted: true })`.
   - [DrivingTestResultScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DrivingTestResultScreen.tsx): Displays breakdown (`>= 80` Recommended Pass, `60–79` Manual Review, `< 60` Retest Recommended).
   - [OnboardingFinalStatusScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/OnboardingFinalStatusScreen.tsx): Polls `GET /api/drivers/onboarding-status/${driverId}` every `15s` while `PENDING_ADMIN_APPROVAL`. On `APPROVED` (`ACTIVE`/`ONBOARDING_COMPLETED`), calls `updateOnboardingGate(driverId, { finalApproved: true })`, dispatches `onboarding_completed: true`, and unlocks `"Go to Driver Dashboard"` (`DashboardScreen`) or `"Recharge Ride Wallet"` (`RechargePlanScreen`).

### 3.7 Account Blocked / Suspended Flow
- If `user.status === 'blocked' || 'suspended'`, `RootNavigation` forces [BlockedScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/BlockedScreen.tsx) (swipe back disabled). `SocketProvider` also listens to `ACCOUNT_STATUS_UPDATE` in real time, speaks an alert via TTS, and triggers redirect. Only Sign Out (`POST /api/auth/signout/:id` + `logoutUser`) is wired.

---

## 4. Driver Availability, Online/Offline & Ride Dispatch Workflow

### 4.1 Going Online / Offline State Machine
Triggered via long-press on the center **`PowerAction`** tab in [DriverTabs.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/DriverTabs.tsx) (which emits `DeviceEventEmitter.emit('executeOfflineToggle')` handled in [Dashboard/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/index.tsx)):

- **Going Online (`!isOnline`)**:
  1. **Ride-Value Wallet Balance Gate**: Checks `walletSummary.available_balance < walletSummary.min_required_balance` (hydrated via `GET /api/wallet/summary`, default `min_required_balance = 1`). If insufficient, blocks going online and prompts `"Insufficient Ride Balance"` with `"Recharge Now"` → `RechargePlanScreen`.
  2. **Permissions & Battery**: Checks Android overlay permission (`FloatingOverlayService`) and Android battery optimization (`notifee.isBatteryOptimizationEnabled()`, opening `BatteryOptimizationModal` if needed).
  3. **API & Services**: Calls `POST /api/drivers/${id}/go-online` (if the backend rejects with a balance/wallet/recharge error, redirects to `RechargePlanScreen`), registers FCM token (`PATCH /api/drivers/${id}/fcm-token`), plays `goonline.mp3`, updates `isOnline: true`, starts `useLocationTracker` (`idle` mode: `20m` filter / `30s` heartbeat) + `backgroundLocationService`, and starts `FloatingOverlayService`.
- **Going Offline (`isOnline`)**:
  1. **Active Live Trip Guard**: Blocked if `currentRide` is a `LIVE` booking or `trip_status` is in `['ARRIVING', 'ARRIVED', 'LIVE', 'ON_TRIP', 'DESTINATION_REACHED']`.
  2. **API & Cleanup**: Calls `POST /api/drivers/${id}/go-offline`, plays `gooffline.mp3`, stops background location tracking, and stops floating overlay (unless an active ride requires it).

### 4.2 Real-Time Ride Feed & Filtering (`useRideFeed`)
Implemented in [useRideFeed.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useRideFeed.ts):
- **Incoming Sources**:
  - Socket events: `NEW_TRIP_REQUEST`, `TRIP_ASSIGNED`.
  - Cold-start / notification tap recovery (`consumeInitialNotification()`, `EVENTS.NOTIFICATION_OPENED`) verified against `GET /api/trips/bytripid/${tripId}`.
  - `AppState` resume & socket reconnect fallback (`GET /api/trips/all`).
- **Filtering & Separation Rules**:
  - **Scheduled Live-Block Guard**: Blocks `LIVE` broadcasts if the driver has a `SCHEDULED` ride whose `scheduled_start_time` is within `-1h` to `+24h` of now.
  - **Scheduled Request Routing**: Non-`ASSIGNED` `SCHEDULED` requests do not enter the dashboard `rideQueue`; instead they refresh `ScheduledRidesScreen` (`useLazyGetIncomingTripsQuery('SCHEDULED')`).
  - **Trip Preference Filtering**: Applied to live broadcasts (`!isDirectAssignment`); outstation trips are checked against `user.tripPreferences.{outstation, roundTrip, oneWay}` (configured in [SettingsModal.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/SettingsModal.tsx); `local` is always forced `true`).
- **Queue Behavior & Timers**:
  - Max queue size: `5` items. `ASSIGNED` rides are pinned at the top ([AssignedRideCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/AssignedRideCard.tsx) — indigo "EXCLUSIVE ASSIGNMENT", no countdown, two-step Decline -> Pass).
  - Live broadcasts render [RideAlertCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/RideAlertCard.tsx) (when 1 request) or [CompactRideAlertCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/CompactRideAlertCard.tsx) (when >1 requests) with `incoming.mp3` loop, vibration, `createdAt`-synced countdown (`15s` default / `28s` fallback), and `2x` distance/time label for round trips.
  - **Manual Decline vs Auto-Expire**:
    - Manual Decline (`rejectRide(id, true)`) marks the trip in `rejectedTripIdsRef`, cancels custom notification, and calls `POST /api/trips/${tripId}/skip`.
    - Auto-Expire (`rejectRide(id, false)`) only removes locally so subsequent wider-radius broadcasts can still target the driver.
- **Accepting a Ride**:
  - Calls `POST /api/trips/${tripId}/accept` (`{ driver_id }`). If the backend rejects with a balance/wallet/recharge message, displays `"Insufficient Ride Balance"` alert with `"Recharge Now"` → `RechargePlanScreen`.
  - **If Scheduled**: sets `driverStatus = 'HAS_UPCOMING_SCHEDULED'`, refreshes scheduled rides, shows confirmation modal.
  - **If Live**: sets `driverStatus = 'ON_TRIP'`, opens `"Start Heading to Pickup?"` bottom sheet → confirming calls `POST /api/trips/${tripId}/arriving`, updates `currentRide` (`ARRIVING`), and navigates to `PickupMapScreen`.

---

## 5. Live Ride & Round-Trip Execution Lifecycle

### 5.1 Complete Trip State Machine

```mermaid
stateDiagram-v2
    [*] --> REQUESTED_OR_ASSIGNED: Broadcast / Direct Assign
    REQUESTED_OR_ASSIGNED --> SKIPPED: Manual Decline (POST /skip)
    REQUESTED_OR_ASSIGNED --> ACCEPTED: POST /trips/:id/accept
    ACCEPTED --> ARRIVING: POST /trips/:id/arriving (PickupMapScreen)
    ARRIVING --> ARRIVED: Swipe Arrive -> POST /trips/:id/arrived (PickupOTPScreen)
    ARRIVED --> VERIFICATION_PENDING: 4-digit OTP Match (VehicleVerificationScreen)
    VERIFICATION_PENDING --> STARTED: 5 Photos Approved -> POST /trips/:id/start (DropMapScreen)
    STARTED --> DESTINATION_REACHED: One-Way Swipe -> POST /trips/:id/destination-reached
    STARTED --> WAITING: Round-Trip Swipe -> POST /trips/:id/waiting (WaitingScreen)
    WAITING --> DAY_HALT: Outstation Toggle ON -> POST /trips/:id/toggle-day-halt
    DAY_HALT --> WAITING: Outstation Toggle OFF
    WAITING --> RETURN_STARTED: Swipe Return -> POST /trips/:id/return-start (ReturnTripMapScreen)
    RETURN_STARTED --> RETURN_REACHED: Swipe Arrive -> POST /trips/:id/return-reached
    DESTINATION_REACHED --> COMPLETED: Payment + Rating -> POST /trips/:id/complete (Deducts Ride Wallet)
    RETURN_REACHED --> COMPLETED: Payment + Rating -> POST /trips/:id/complete (Deducts Ride Wallet)
    ARRIVING --> CANCELLED: Driver/Rider/Admin Cancel
    ARRIVED --> CANCELLED: Driver/Rider/Admin Cancel
    STARTED --> MID_CANCELLED: Mid-Trip Cancel
```

### 5.2 Step-by-Step Execution Screens (`src/Screens/Requests/`)

| Step | Screen & Route | Key Mechanics, Guards & Transitions |
|---|---|---|
| **1. Pickup Navigation** | [PickupMapScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PickupMapScreen.tsx) (`PickupMapScreen`) | Joins `trip_${tripId}`, emits `DRIVER_HEADING_TO_PICKUP`, snaps GPS (`2m` filter) to Google `MapViewDirections` polyline, emits `updateDriverLocation` every `>=10m` or `>=20s`. Auto-expands sheet & speaks arrival at `<= 50m`. Swipe `"Reached Pickup"` (confirms if distance `> 0.5km`) → `POST /arrived` → `PickupOTPScreen`. On reload if `ARRIVED` and `otp_verified_${tripId}` is set, skips to `VehicleVerificationScreen`. |
| **2. Rider OTP** | [PickupOTPScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PickupOTPScreen.tsx) (`PickupOTPScreen`) | 4-digit OTP validated against `ride.otp` (shake + error haptic on mismatch). Match writes `otp_verified_${tripId} = 'true'` to AsyncStorage, sets `VERIFICATION_PENDING`, and replaces with `VehicleVerificationScreen`. |
| **3. Vehicle & Selfie Verification** | [VehicleVerificationScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/VehicleVerificationScreen.tsx) (`VehicleVerificationScreen`) | States: `COLLECTING` → `VERIFYING` → `APPROVED` / `REJECTED`. Driver captures **1 selfie** (`SmartSelfieScreen`) + **4 car photos** (`front`, `back`, `left`, `right` via `SequentialCameraModal` or individual camera). Uploads to S3 and calls `POST /api/drivers/trip-verification/submit/${driverId}`. Listens to `TRIP_VERIFICATION_APPROVED`/`REJECTED` sockets AND polls `GET /api/drivers/trip-verification/status/${driverId}` every `3s`. On `APPROVED`, calls `POST /trips/${tripId}/start` → `DropMapScreen`. |
| **4. En Route to Drop** | [DropMapScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/DropMapScreen.tsx) (`DropMapScreen`) | Tracks snapped route to `drop_lat, drop_lng`. At `<= 50m`, speaks prompt and triggers Notifee alert (`trip_alerts`). Swipe `"Reached Destination"` (with `> 0.5km` guard):<br>• **Round Trip / Outstation Round Trip** → `POST /waiting` → `WaitingScreen`<br>• **One-Way / Outstation One-Way** → `POST /destination-reached` → `PaymentCollectionScreen` |
| **5. Waiting / Day Halt** *(Round-Trip only)* | [WaitingScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/WaitingScreen.tsx) (`WaitingScreen`) | Persistent waiting timer anchored to `wait_started_at` (fallback AsyncStorage `@waiting_start_${trip_id}`). For `OUTSTATION_ROUND_TRIP`, driver can toggle `DAY_HALT` (`POST /toggle-day-halt`), which pauses GPS tracking and locks the return swipe. Swipe `"Start Return Trip"` (with confirm modal) → `POST /return-start` → `ReturnTripMapScreen`. |
| **6. Return Trip** *(Round-Trip only)* | [ReturnTripMapScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ReturnTripMapScreen.tsx) (`ReturnTripMapScreen`) | Navigates back to `return_lat/lng \|\| pickup_lat/lng` with `50m` arrival voice/Notifee alert and `500m` swipe guard. Calls `POST /return-reached` → `PaymentCollectionScreen`. |
| **7. Payment, Rating & Wallet Deduction** | [PaymentCollectionScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PaymentCollectionScreen.tsx) (`PaymentCollectionScreen`) | Displays fare breakdown (`base_fare`, `distance_fare`, `time_fare`, `driver_allowance`, `waiting_charges`, tolls/night charges, `total_fare`), Payment Mode (`CASH` or `UPI` with gallery QR picker), and 1–5 Star Rider Rating (default `5`). `"End Trip"` calls `POST /trips/${tripId}/complete` (invalidating `['Driver', 'RideWallet']`; backend deducts the ride charge from the driver's 10x Ride-Value Wallet **only upon completion** and emits `WALLET_DEDUCTED`/`WALLET_UPDATED`) → shows 5s completion view → `clearAcceptedRide()` → resets to `DashboardScreen`. |

### 5.3 Cancellation & Post-Trip Rating Flows
- **Driver-Initiated Cancel**: Available on `PickupMapScreen`, `PickupOTPScreen`, `DropMapScreen`, `ReturnTripMapScreen`, and `ScheduledRidesScreen` via `CancellationModal` (`POST /api/trips/cancel/${tripId}` with `{ cancel_reason, cancel_by, notes }`). Cancelled rides incur **no** ride-wallet deduction.
- **Rider/Admin-Initiated Cancel**: Handled globally in [RootNavigation.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/RootNavigation.tsx) and [SocketProvider.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Socket/SocketProvider.tsx) across socket cancel events (`TRIP_CANCELLED`, `rider_cancelled`, `SCHEDULED_RIDE_CANCELLED`, `trip_updated`), FCM `EVENTS.TRIP_CANCELLED`, and `30s` `getTripById` safety polling—clearing `rideSlice`, cancelling reminders, speaking alert via TTS, and resetting to `DashboardScreen`.
- **Rider Rating Notification**: Socket event `TRIP_RATED` opens `RatingReceivedModal` on `Dashboard/index.tsx`.

---

## 6. Scheduled Rides Workflow

Implemented in [ScheduledRidesScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ScheduledRidesScreen.tsx), [ScheduledRideDetailsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ScheduledRideDetailsScreen.tsx), and [scheduledRideService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/scheduledRideService.ts).

### 6.1 Discovery & Sync
- `ScheduledRidesScreen` (also mounted as the **`Requests`** bottom tab) polls `GET /api/trips/all?booking_type=SCHEDULED` every `10s` (`30s` on tab badge) and listens to `NEW_SCHEDULED_RIDE`, `SCHEDULED_RIDE_TAKEN`, `SCHEDULED_RIDE_CANCELLED`, `TRIP_REMOVED`, and `trip_updated`.
- Tabs: **Accepted Ride** (`live` — driver's accepted scheduled booking) vs **Scheduled Rides** (`scheduled` — open requests), with date strip (`All`, `Today`, `+2 days`, custom picker), ride-type chips, and sort (`time`, `price`, `distance`).

### 6.2 Acceptance Pre-Conditions & Overlap Guards
Before calling `POST /api/trips/${tripId}/accept`, `ScheduledRidesScreen` enforces:
1. Active internet connection (`NetInfo`).
2. **Single Accepted Ride Lock**: Driver cannot accept if an active/accepted ride already exists (`acceptedRide`).
3. **Ride-Value Wallet Eligibility (`useRideWallet.ensureRideEligibility()`)**: Verifies `available_balance >= min_required_balance` (without deducting on accept; deduction happens only on trip completion). If insufficient (or if backend returns a balance/wallet/recharge error), prompts `"Insufficient Ride Balance"` → `RechargePlanScreen`. *(Replaces the legacy `'week'`/`'month'` subscription tier & expiry date check.)*
4. **1-Hour Conflict Guard (`checkOverlap`)**: Rejects if `|candidateStart - existingStart| < 1 hour`.

### 6.3 Local Alarms & Execution Handoff
- On acceptance, `scheduledRideService.scheduleRideReminders(rideId, startTime)` schedules 4 Notifee timestamp notifications (`sound_3.mp3`):
  - **-60 min** (`REMINDER`)
  - **-30 min** (`ALARM` with `fullScreenAction` + iOS `critical: true` warning of re-dispatch in 10 min if offline)
  - **-10 min** (`ALARM`)
  - **0 min** (`ALARM`)
- The accepted ride appears on Dashboard's `UpcomingAcceptedRide` card and Scheduled Rides' **Accepted Ride** tab.
- When ready to depart, **Start Navigation** verifies `isOnline === true` and confirms trip status via `GET /api/trips/bytripid/${tripId}` before calling `POST /trips/${tripId}/arriving`, setting `driverStatus = 'ON_TRIP'`, emitting `DRIVER_HEADING_TO_PICKUP`, and opening `PickupMapScreen`.

---

## 7. Real-Time Networking, Background Services & Notifications

### 7.1 Socket.IO Service (`socketService` & `SocketProvider`)
Implemented in [socketService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/socketService.ts) and [SocketProvider.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Socket/SocketProvider.tsx):
- Connects to `API_URL` (`transports: ['websocket']`) whenever `driverId && accessToken` exist, with `auth: { token, userId, role }` and infinite reconnection (`1s`–`5s`).
- Stores persistent callbacks in `persistentListeners` and auto-rejoins `JOIN_DRIVER_ROOM`, `driver_${driverId}`, `kyc_${driverId}`, and `trip_${tripId}` on reconnect.
- On `connect_error` with token errors, re-reads `storage.getAccessToken()` and reconnects.
- On `connect`, force-refetches `GET /api/trips/active?driver_id=${driverId}` (preserving local scheduled or recently accepted live rides if `getActiveTrip` returns null).
- **Global Listeners in `SocketProvider`**:
  - `receiveChatMessage` → increments `chatSlice` unread count + speaks & shows toast when not viewing that ride's chat.
  - `trip_updated`, `TRIP_CANCELLED`, `rider_cancelled`, `SCHEDULED_RIDE_CANCELLED` → reconciles active trip & executes global cancellation handler.
  - `NEW_SCHEDULED_RIDE` → toast & voice prompt when outside `ScheduledRides`.
  - `DOCUMENT_STATUS_UPDATE` → invalidates `['Documents', 'Driver']` and re-fetches sanitized profile.
  - `ACCOUNT_STATUS_UPDATE` → updates `status` / `status_reason` in `userSlice` and speaks alert if blocked/suspended.
  - `WALLET_UPDATED`, `WALLET_CREDITED`, `WALLET_DEDUCTED` → invalidates `['RideWallet', 'Driver']` and syncs `userSlice.user.wallet_balance` and `userSlice.user.ride_wallet`.

### 7.2 Foreground & Background Location Tracking
Implemented in [useLocationTracker.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useLocationTracker.ts) and [backgroundLocationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/backgroundLocationService.ts):
- **Profiles**:
  - `moving` (active trip): `distanceFilter: 10m`, `heartbeat: 20s`, `enableHighAccuracy: true`.
  - `idle` (online waiting): `distanceFilter: 20m`, `heartbeat: 30s`, `enableHighAccuracy: false`.
- **Android 14+ Foreground-to-Background Handoff**:
  - While `AppState === 'active'`, `useLocationTracker` runs `Geolocation.watchPosition` and starts `react-native-background-actions` (`vDriveLocationTracking`, `foregroundServiceType: ['location']`) in the foreground so Android permits continuous background tracking.
  - When `AppState` moves to `background`/`inactive`, `useLocationTracker` pauses its foreground watcher and `backgroundLocationService` takes over `driver_location_update` + `updateDriverLocation` emissions.
  - Active navigation screens (`PickupMapScreen`, `DropMapScreen`, `ReturnTripMapScreen`) pass `suppressEmission: isTracking && !isSimulating` to `useLocationTracker` so they emit snapped polyline coordinates with ETA/distance instead of raw GPS.
- **Foreground Service Notification**: Displays `'🚀 Ready to Earn!'` (idle) or `'🚗 Trip in Progress'` (active trip).

### 7.3 Android Floating Overlay Bubble
Implemented in [floatingOverlayService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/floatingOverlayService.ts) and [RootNavigation.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/RootNavigation.tsx):
- Requires `SYSTEM_ALERT_WINDOW` (`foregroundServiceType="specialUse"`).
- Renders a draggable `56dp` circular bubble snapping to screen edges; tapping brings `MainActivity` to front and emits `onFloatingButtonTapped` to redirect back to the active trip screen.
- Synced states: `'INCOMING_RIDE'` (`ARRIVING`/`ARRIVED`/`ACCEPTED`), `'ACTIVE_TRIP'` (`LIVE`/`STARTED`/`ON_TRIP`), `'ROUND_TRIP_WAITING'` (`WAITING`/`DAY_HALT`), `'DEFAULT'` (online/other), or stopped when offline/logged out.

### 7.4 Push Notifications (FCM, Notifee & Custom Android Ride Alert)
Implemented in [notificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/notificationService.ts) and [CustomNotificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/CustomNotificationService.ts):
- **Notification Channels**: `ride_requests` (`HIGH`), `general` (`HIGH`), `video_kyc_calls_v2` (`HIGH`, `bypassDnd: true`, `sound: 'incoming'`, `AndroidCategory.CALL`), `scheduled_rides_v2` (`sound_3`), `scheduled_alerts_v2` (`sound_3`), `scheduled_alerts_loud_v2` (`sound_3`), `trip_alerts`, `default`.
- **Foreground**:
  - `FORCE_LOGOUT` → immediate alert + `logoutUser`.
  - `VIDEO_KYC_INCOMING_CALL` / `VIDEO_KYC_CALL_CANCELLED` / `VIDEO_KYC_CALL_MISSED` → emits `EVENTS.VIDEO_KYC_INCOMING_CALL` / `VIDEO_KYC_CALL_ENDED` to `VideoKycIncomingCallBanner`.
  - Deduplicates active ride requests, `CHAT_MESSAGE`, and `SUPPORT_REPLY` (handled in-app via Socket.IO); handles cancellation types (`EVENTS.TRIP_CANCELLED`).
- **Background / Quit**:
  - `VIDEO_KYC_INCOMING_CALL` → displays ongoing full-screen Notifee call notification (`kyc_call_${sessionId}`) with `Accept` (`kyc_accept`) and `Decline` (`kyc_decline` → headless `POST /api/kyc/video/driver-decline/${sessionId}`) action buttons and `45s` timeout.
  - `VIDEO_KYC_CALL_CANCELLED` / `VIDEO_KYC_CALL_MISSED` → cancels ringing notification (and shows missed call alert on `general`).
  - `FORCE_LOGOUT` → immediate `logoutUser`.
  - `CHAT_MESSAGE` → increments `chatSlice.unreadCounts[rideId]`.
  - `NEW_RIDE_REQUEST` / `RIDE_REQUEST` (Android) → renders `CustomNotificationModule.displayCustomNotification` (`RemoteViews` with distance, fare, `VIEW RIDE` button, and `setFullScreenIntent`).
  - Tap / Cold-Start → captured early into `cachedInitialNotification` / `cachedInitialKycCall` / `getInitialRideRequest()` and routed to ride alert, `VideoKycIncomingCallBanner`, `ScheduledRides`, `RechargePlanScreen` (`LOW_WALLET_BALANCE`), `RideWalletScreen` (`WALLET_TRANSACTION`), or `ChatScreen`.

### 7.5 In-Trip Rider Chat
Implemented in [Chatscreen/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Chatscreen/index.tsx) and [useChat.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useChat.ts):
- Joins room via `joinChat` (`{ rideId, userId }`) and broadcasts `chatPresence` (`appState`, `currentScreen`).
- Supports text, 5 localized quick-reply chips, camera/gallery images, and live GPS location cards (`MapView` `liteMode`).
- Tracks message status (`pending` → `sent` → `delivered` → `seen`) via `messageDelivered`, `messageDeliveredToUser`, `messageSeenUpdate`, resets `chatSlice` unread count on focus, and disables input (`isChatDisabled = true`) if the trip reaches `CANCELLED` or `COMPLETED`.

---

## 8. Ride-Value Wallet (10x Recharge), Cash Wallet, Earnings & Performance Workflows

### 8.1 10x Prepaid Ride-Value Model (Business Rules)
The driver app uses a **Recharge-Amount-Based Ride-Value Wallet** instead of recurring subscription plans:
- **10x Conversion Multiplier**: When a driver pays a one-time recharge amount (e.g., `₹50`, `₹100`, `₹200`, `₹500`, `₹1,000` configured by backend `GET /api/recharge-plans`), the Ride Wallet is credited with `10x` ride value (e.g., Pay `₹100` → Receive `₹1,000` Ride Value).
- **No Expiry & No Auto-Renewal**: Credited ride value **never expires** and has **no auto-renewal or recurring charges**.
- **Non-Refundable & Segregated**: Recharges are **non-refundable** and stored separately from the driver's cash/top-up wallet (`/drivers/wallet`) and earnings records.
- **Post-Ride Deduction Only**: Ride charges are deducted **only after successful ride completion** (`POST /api/trips/:tripId/complete`), never when going online or accepting/cancelling a ride.
- **Eligibility & Low-Balance Thresholds**: Normalized in [walletUtils.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/walletUtils.ts) and enforced via [useRideWallet.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useRideWallet.ts):
  - `min_required_balance` (default `₹1`): Required to go online and to accept live/scheduled rides.
  - `low_balance_threshold` (default `₹100`): Triggers amber low-balance warning banners on Dashboard (`RechargeCard`) and `RideWalletScreen` (red banner at `₹0`).

### 8.2 Recharge Checkout & Recovery Workflow (`RechargePlanScreen` → `RechargeSuccessScreen`)
Implemented in [SubscriptionPlanScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SubscriptionPlanScreen.tsx) (registered in `RootNavigation` as `RechargePlanScreen`) and [RechargeSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RechargeSuccessScreen.tsx):

```mermaid
flowchart TD
    A[RechargePlanScreen] --> B[GET /api/recharge-plans + GET /api/wallet/summary + GET /api/promos/available]
    B --> C[Select Recharge Plan - default ₹100]
    C --> D[Optional: Validate Promo/Referral Code via POST /api/promos/validate]
    D --> E[Tap Recharge -> Lock isSubmittingRef + generateIdempotencyKey]
    E --> F[POST /api/wallet/recharge/create-order]
    F --> G[RazorpayCheckout.open - One-Time Payment]
    G -- Success --> H[POST /api/wallet/recharge/verify]
    G -- Cancelled / Failed --> I[PaymentFailedScreen with onRetry]
    H -- CREDITED / SUCCESS --> J[Reset Stack -> RechargeSuccessScreen + RNPrint Receipt]
    H -- PENDING or 5xx / Network Error --> K[Pending Verification Recovery Modal]
    K -- Tap Check Status & Verify --> L[GET /api/wallet/recharge/status/:orderId]
    L -- CREDITED via Webhook --> J
    L -- Not Yet Credited --> H
```

1. **Plan & Balance Hydration**:
   - Calls `GET /api/recharge-plans` (`normalizeRechargePlans` filters active plans and sorts by `display_order`, `recharge_amount`; auto-selects the `₹100` plan or first available).
   - Calls `GET /api/wallet/summary` and displays current `available_balance` in the top banner and header pill (tapping pill opens `RideWalletScreen`).
2. **Promo & Referral Bonus Application**:
   - Displays up to 4 quick chips from `GET /api/promos/available` plus uppercase code input.
   - Calls `POST /api/promos/validate` with `{ code, amount: selectedPlan.ride_value }`. Valid codes apply `bonusRideValue` (`discountAmount`) as extra Ride Value on top of the 10x plan credit (changing the selected plan clears the applied promo).
3. **Idempotent One-Time Payment Execution**:
   - `isSubmittingRef` prevents duplicate taps or concurrent Razorpay launches.
   - Generates `idempotency_key` (`rch_<timestamp>_<rand>`) and calls `POST /api/wallet/recharge/create-order` with `{ plan_id, idempotency_key, promo_code? }`.
   - Opens `RazorpayCheckout.open` using `amount_paise`, `order_id`, `razorpay_key_id || Config.RAZORPAY_KEY_ID`, and prefilled driver details.
   - Calls `POST /api/wallet/recharge/verify` with `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`.
4. **Network / Pending Verification Recovery (Anti-Double-Charge Guard)**:
   - If `verify` returns `payment_status === 'PENDING'` / `wallet_credit_status === 'PENDING'`, OR fails with a network/timeout/`>=500` error after Razorpay succeeded, the screen opens the **Verification Pending** recovery modal instead of `PaymentFailedScreen` so the driver is never prompted to pay twice.
   - Tapping **"Check Status & Verify"** first queries `GET /api/wallet/recharge/status/${orderId}` (completing immediately if a server webhook already marked `wallet_credit_status === 'CREDITED'`), and otherwise replays `verifyRechargePayment`.
5. **Success & Receipt (`RechargeSuccessScreen`)**:
   - Resets navigation stack to `[DashboardScreen, RechargeSuccessScreen]` (hardware back routes to `RideWalletScreen`).
   - Displays `rideValueCredited`, optional `bonusRideValue` + `promoCode`, `actualPaid`, `available_balance`, `transactionReference`, `paymentId`, and supports PDF receipt export via `RNPrint.print(...)`.

### 8.3 Ride Wallet Ledger & Dashboard Integration (`RideWalletScreen` & `RechargeCard`)
- **Ride Wallet Ledger ([RideWalletScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RideWalletScreen.tsx))**:
  - Fetches `GET /api/wallet/summary` and `GET /api/wallet/transactions?limit=100&offset=0`.
  - Displays green summary card (`available_balance`, `total_credited`, `total_deducted`, `Never Expires`, `Non-refundable`, `"Recharge 10x"` CTA), low-balance warning banner, policy card, and filter chips: `ALL`, `RECHARGE`, `COMPLETED_RIDE`, `ADMIN_ADJUSTMENT` (normalizer also supports `REFERRAL_REWARD` and `PROMO_BONUS`).
  - Tapping any ledger row opens a bottom-sheet detail modal showing `transaction_reference` (with clipboard copy), `source`, `status`, `actual_payment_amount`, `payment_reference`, `ride_id`, `balance_before`, `balance_after`, and timestamp.
- **Dashboard Components**:
  - [SubscriptionCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/SubscriptionCard.tsx) (exports `RechargeCard`): Renders the Dashboard Ride Wallet card with dynamic gradient (green when healthy, amber when `<= low_balance_threshold`, red when `₹0`), `"Recharge"` CTA (`RechargePlanScreen`), and `"Ride Wallet"` footer link (`RideWalletScreen`).
  - [DashboardProfileHeader.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/DashboardProfileHeader.tsx): Displays live `walletBalance` pill next to the Online/Offline status badge.
  - [QuickActions.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/QuickActions.tsx): Exposes **`Recharge 10x`** (`RechargePlanScreen`), **`Ride Wallet`** (`RideWalletScreen`), and **`My Wallet`** (`WalletScreen`).
  - `Dashboard/index.tsx` (`combinedActivity`): Merges today's rides, 10x Ride Wallet transactions, and legacy wallet credits into the Dashboard `RecentActivity` feed.

### 8.4 Legacy Cash / Top-Up Wallet (`WalletScreen`, `AddMoneyScreen`, `WalletPinSetupScreen`)
Maintained separately under `/api/drivers/wallet/:driverId/*`:
- **Wallet Hub ([WalletScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/WalletScreen.tsx))**: Displays balance (`GET /api/drivers/wallet/:id/balance`) and transactions (`GET /api/drivers/wallet/:id/transactions`) with backwards-computed closing balances, plus quick actions (`Add Money`, `RechargePlanScreen`, `TransactionHistoryScreen`, `WalletPinSetupScreen`).
- **Add Money ([AddMoneyScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/AddMoneyScreen.tsx))**: Minimum ₹100 → `POST /api/drivers/wallet/:id/topup/order` → `RazorpayCheckout.open` → `POST /api/drivers/wallet/:id/topup/verify` → `WalletSuccessScreen` (with `RNPrint` receipt) or `PaymentFailedScreen`.
- **Wallet PIN ([WalletPinSetupScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/WalletPinSetupScreen.tsx))**: 2-step 4-digit PIN entry & confirmation → `POST /api/drivers/wallet/:id/setup-pin` → sets `user.has_wallet_pin = true`.

### 8.5 Earnings, Ride Activity, Performance & Referrals
- **Earnings ([EarningsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/EarningsScreen.tsx), [EarningsTransactionsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/EarningsTransactionsScreen.tsx))**: Filterable (`lifetime`, `month`, `week`, `today`, custom date range) with `LineChart` trend, `PieChart` fare breakdown (Base, Extra Timing, Incentives, Tips), and drill-down to `RideDetailScreen` or `TransactionDetailScreen`.
- **Ride Activity ([RideActivityScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RideActivityScreen.tsx), [RideDetailScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RideDetailScreen.tsx))**: Date/status filters, `MapView` trip trace, `trip_changes` timeline, `RNPrint` invoice, Share summary, Rider call/SMS, and `"Report Issue"` modal (`POST /api/support/tickets`).
- **Driver Performance ([DriverPerformanceScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/DriverPerformanceScreen.tsx), [performanceUtils.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/performanceUtils.ts))**: Computes weighted `0–100` score across Rating (30%), Acceptance (25%/30%), Completion (25%/30%), On-Time (10% or redistributed), and Low-Cancellation (10%), syncs score to `POST /api/drivers/performance/:id/percentile`, and displays city percentile & up to 3 improvement tips.
- **Refer & Earn ([ReferEarnScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ReferEarnScreen.tsx))**: Fetches `GET /api/drivers/referral/code` & `/stats`, allows copying/sharing referral code and earned **ride wallet reward bonus** coupons (applicable on `RechargePlanScreen`).

---

## 9. Profile, Support, SOS Emergency, Localization & Theme

### 9.1 Profile, Documents & Settings
- **Profile Hub ([Profile/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/index.tsx))**: Refreshes `GET /api/drivers/:id` & ride activity on focus, persists custom cover banner index (`setBannerIndex`), and links to 12 account modules (`Performance`, `Profile Info`, `Trusted Contacts`, `Recharge Ride Wallet`, `Ride Wallet (10x)`, `My Wallet`, `Earnings`, `Refer and Earn`, `Activity`, `Documents`, `Settings`, `Help & Support`).
- **Profile Details & Documents ([ProfileDetailsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileDetailsScreen.tsx), [ProfileDocumentsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileDocumentsScreen.tsx))**: Computes profile completion (`calculateCompletion`: 30% personal/selfie, 40% docs, 15% address, 15% email/contacts), allows zooming approved docs or re-uploading rejected/missing ones.
- **Settings ([ProfileSettingsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileSettingsScreen.tsx))**: Toggles vibration (`PATCH /api/drivers/:id`), dark/light theme (`ThemeContext`), language (`en` → `ta` → `hi`), and Logout (`POST /api/auth/signout/:id` + `logoutUser`).

### 9.2 SOS & Trusted Contacts
- **Trusted Contacts ([SosContactsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SosContactsScreen.tsx))**: `GET / POST / DELETE /sos/contacts` (max **5** contacts; phonebook import via `react-native-select-contact`).
- **Emergency Support ([EmergencySupportScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/EmergencySupportScreen.tsx))**: Confirms & triggers `POST /api/sos/trigger` (`{ trip_id }`) + dials `tel:112`; quick dials Police (`112`), Ambulance (`108`), Traffic (`103`), Helpline (`1800123456`); shares live Google Maps coordinates.
- **In-Ride SOS**: Triggerable from `PickupMapScreen`, `DropMapScreen`, `WaitingScreen`, `ReturnTripMapScreen` (`useTriggerSosMutation`), and `NavigationScreen` (which also streams `POST /sos/location` every `5s` and resolves via `POST /sos/resolve`).

### 9.3 Support Module (`src/Screens/Profile/Support/`)
- **Help Center ([HelpCenterScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/HelpCenterScreen.tsx))** → search submits to **Chatbot ([ChatbotScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/ChatbotScreen.tsx))** (`POST /api/support/chatbot/message`, max 20-message history), topics (including **`Recharge & Ride Wallet`**) route to **FAQs ([FAQScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/FAQScreen.tsx))** (local FAQs updated for 10x Ride Wallet), or **Call (`18001234567`)**.
- **Ticket History ([ChatHistoryScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/ChatHistoryScreen.tsx))** (`GET /api/support/tickets/driver/:driverId`, grouped `Today`, `Yesterday`, `This Week`, `Older`) → **Ticket Chat ([TicketChatScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/TicketChatScreen.tsx))** (polls `GET /api/support/tickets/:ticketId/messages` every `5s`).
- **Contact Support (`ContactSupportScreen`)**, **About App (`AboutAppScreen`)**, **Legal Agreements (`LegalAgreementsScreen`)**.

### 9.4 Localization (`i18n`) & Theme
- **Languages**: English (`en`), Tamil (`ta`), Hindi (`hi`) in `src/i18n/languages/{en,hi,ta}.json`. [languageSizings.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/languageSizings.ts) scales font sizes (`ta * 0.82`, `hi * 0.93`) and line heights (`ta * 1.15`, `hi * 1.05`) to prevent clipping.
- **Theme**: `light`, `dark`, `system` persisted in AsyncStorage (`themeMode`) via [ThemeContext.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/context/ThemeContext.tsx).

---

## 10. API & Socket Contract Reference + Production Readiness Audit

### 10.1 Consolidated API Endpoints (`/api/*`)
- **Auth**: `POST /auth/request-otp`, `POST /auth/verify-otp`, `POST /auth/refresh-token`, `GET /auth/me`, `POST /auth/signout/:id`
- **Driver & Onboarding**: `POST /drivers`, `POST /drivers/admin-verify/:id`, `GET /drivers/me`, `DELETE /drivers/me`, `POST /drivers/me/reset`, `GET /drivers/:id`, `PATCH /drivers/:id`, `POST /drivers/:id/go-online`, `POST /drivers/:id/go-offline`, `PATCH /drivers/:driverId/fcm-token`, `GET /drivers/onboarding-status/:driverId`
- **Documents & Trip Verification**: `GET /drivers/documents/driver/:driverId`, `POST /drivers/documents/upload-url/:driverId`, `POST /drivers/documents/save/:driverId`, `POST /drivers/documents/submit/:driverId`, `POST /drivers/trip-verification/submit/:driverId`, `GET /drivers/trip-verification/status/:driverId`
- **Video KYC**: `POST /kyc/video/request/:driverId`, `GET /kyc/video/status/:driverId`, `GET /kyc/video/token/:sessionId`, `POST /kyc/video/retry/:sessionId`, `POST /kyc/video/timeout-to-schedule/:sessionId`, `POST /kyc/video/cancel/:sessionId`, `GET /kyc/video/appointment/:driverId`, `POST /kyc/video/driver-accept/:sessionId`, `POST /kyc/video/driver-decline/:sessionId`
- **Driving Test**: `GET /driving-test/eligibility/:driverId`, `GET /driving-test/routes/assigned/:driverId`, `POST /driving-test/start`, `POST /driving-test/recordings/upload-url`, `POST /driving-test/recordings/segment`, `POST /driving-test/telemetry`, `POST /driving-test/checkpoint`, `POST /driving-test/complete`, `GET /driving-test/result/:sessionId`
- **Trips**: `GET /trips/all`, `GET /trips/active`, `GET /trips/bytripid/:tripId`, `POST /trips/:tripId/{accept,skip,arriving,arrived,start,destination-reached,waiting,toggle-day-halt,return-start,return-reached,complete}`, `POST /trips/cancel/:tripId`
- **Ride-Value Wallet (10x Recharge) & Promos**: `GET /recharge-plans`, `POST /wallet/recharge/create-order`, `POST /wallet/recharge/verify`, `GET /wallet/recharge/status/:orderId`, `GET /wallet/balance`, `GET /wallet/summary`, `GET /wallet/transactions`, `GET /promos/available`, `POST /promos/validate`
- **Legacy Wallet, Earnings & Performance**: `GET /drivers/wallet/:driverId/{balance,transactions}`, `POST /drivers/wallet/:driverId/topup/{order,verify}`, `POST /drivers/wallet/:id/setup-pin`, `GET /drivers/earnings/:driverId/{summary,transactions}`, `GET /drivers/today-overview/:driverId`, `GET /drivers/activity/:driverId`, `GET /drivers/performance/:driverId`, `POST /drivers/performance/:id/percentile`
- **SOS, Referral & Support**: `GET/POST /sos/contacts`, `DELETE /sos/contacts/:id`, `POST /sos/trigger`, `POST /sos/location`, `POST /sos/resolve`, `GET /drivers/referral/{code,stats}`, `POST /drivers/referral/apply`, `GET /support/faqs`, `POST /support/chatbot/message`, `POST /support/tickets`, `GET /support/tickets/driver/:driverId`, `GET /support/tickets/:ticketId/messages`

### 10.2 Consolidated Socket.IO Events
- **Emitted by Driver**: `join`, `leave`, `JOIN_DRIVER_ROOM`, `JOIN_KYC_SESSION`, `driver_location_update`, `updateDriverLocation`, `DRIVER_HEADING_TO_PICKUP`, `KYC_REQUEST_VIDEO`, `KYC_REQUEST_RETRY`, `KYC_TIMEOUT_EXPIRED`, `KYC_CANCEL_REQUEST`, `KYC_DRIVER_JOINED`, `KYC_DRIVER_LEFT`, `joinChat`, `chatPresence`, `sendChatMessage`, `typing`, `messageSeen`
- **Listened by Driver**: `NEW_TRIP_REQUEST`, `TRIP_ASSIGNED`, `TRIP_REMOVED`, `TRIP_CANCELLED`, `rider_cancelled`, `SCHEDULED_RIDE_CANCELLED`, `trip_updated`, `NEW_SCHEDULED_RIDE`, `SCHEDULED_RIDE_TAKEN`, `SCHEDULED_REMINDER`, `TRIP_VERIFICATION_APPROVED`, `TRIP_VERIFICATION_REJECTED`, `TRIP_RATED`, `DOCUMENT_STATUS_UPDATE`, `ACCOUNT_STATUS_UPDATE`, `WALLET_UPDATED`, `WALLET_CREDITED`, `WALLET_DEDUCTED`, `KYC_QUEUE_UPDATE`, `KYC_CALL_ACCEPTED`, `KYC_APPOINTMENT_SCHEDULED`, `DRIVER_INCOMING_VIDEO_KYC`, `VIDEO_KYC_CALL_CANCELLED`, `KYC_ADMIN_PROMPT`, `KYC_RESULT`, `KYC_ADMIN_DISCONNECTED`, `receiveChatMessage`, `chatHistory`, `typingUpdate`, `messageDelivered`, `messageDeliveredToUser`, `messageSeenUpdate`

### 10.3 Observed Codebase Gaps & Production Readiness Audit
Items below were directly verified in the current `Recharge-Plan-Update` codebase and should be addressed before production sign-off:

1. **Support Push Deep-Link Typo ([notificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/notificationService.ts#L773))**:
   - `SUPPORT_REPLY` calls `navigate('HelpCenter_Nav', { openChat: true })` using a literal string instead of `'HelpCenterScreen'` (`HelpCenter_Nav`).
2. **Legacy Subscription Copy Remaining in UI & Translations**:
   - [PaymentFailedScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/PaymentFailedScreen.tsx#L166): When `route.params?.onRetry` is passed (as from `RechargePlanScreen`), the tertiary button text reads `'Go Back to Subscriptions'`.
   - [WalletScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/WalletScreen.tsx#L241-L246): Quick action navigating to `RechargePlanScreen` is still labeled `t('subscription', 'Subscription')`.
   - [en.json](file:///Users/karthikeyan/t2drive/driver-app-native/src/i18n/languages/en.json#L1233-L1256) (and `hi.json` / `ta.json`): Keys like `refer_hero_subtitle`, `refer_coupon_hint`, and `refer_step_4` still reference `"subscription coupons"` in English/localized strings, whereas `ReferEarnScreen.tsx` fallback copy was updated to `"ride wallet reward bonuses"`.
3. **Hardcoded Razorpay Test Key Fallback**:
   - [SubscriptionPlanScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SubscriptionPlanScreen.tsx#L332) and [AddMoneyScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/AddMoneyScreen.tsx#L55) fall back to `'rzp_test_SCjewpaZ96XBWa'` if `Config.RAZORPAY_KEY_ID` (or `orderData.razorpay_key_id`) is missing. Ensure production `.env` configures live `RAZORPAY_KEY_ID` and fail explicitly instead of falling back to a test key in release builds.
4. **Socket Listener Cleanup ([SocketProvider.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Socket/SocketProvider.tsx#L260))**:
   - Registers `handleTripUpdated` on `'trip_updated'` (line 172), but cleanup calls `socketService.off("trip_updated", handleGlobalCancellation)` instead of `handleTripUpdated`.
5. **Support Ticket Reply Stub ([TicketChatScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/TicketChatScreen.tsx#L38-L42))**:
   - `handleSendMessage` still logs a `TODO` instead of calling a reply API mutation.
6. **Unwired / Placeholder Support Actions**:
   - [BlockedScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/BlockedScreen.tsx#L71): `"Contact Support"` button `onPress` is an empty stub.
   - [HelpCenterScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/HelpCenterScreen.tsx#L252-L256): `email` card (`support@t2drive.com`) has no `mailto:` handler and `'whatsapp'` navigates to `ChatbotScreen`.
   - [ProfileDocumentsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileDocumentsScreen.tsx#L436): `SupportCard` passes `onPress={() => {}}`.
7. **Pickup OTP Exposure ([PickupOTPScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PickupOTPScreen.tsx#L420))**:
   - Renders `Verify OTP : {ride?.otp}` directly in the UI; gate behind `__DEV__` before shipping to production.
8. **Chat Image Upload ([Chatscreen/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Chatscreen/index.tsx#L173-L184))**:
   - Passes local `image.path` directly to `sendImage()` over Socket.IO rather than uploading to S3 first.
9. **Legacy / Unused Modules Remaining in Source**:
   - [PaymentMethodModal.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Components/PaymentMethodModal.tsx) (legacy subscription checkout modal — no longer imported anywhere), `src/redux/documentSlice.ts` (unmounted in `store.ts`), `src/Socket/socket.ts` (unused alongside `socketService.ts`), `src/store/rideStore.ts` (unused alongside `rideSlice.ts`), `src/hooks/useVerificationTimer.ts`, `src/services/DrivingVideoUploadService.ts`, and `src/Screens/Dashboard/dashComponents/GoOfflineTab.tsx` (replaced by `DriverTabs` long-press). Also note `RechargePlanScreen` and `RechargeCard` still live in files named `SubscriptionPlanScreen.tsx` and `SubscriptionCard.tsx`.
