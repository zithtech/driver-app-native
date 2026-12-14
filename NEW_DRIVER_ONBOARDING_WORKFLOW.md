# Driver App — Complete Production Workflow Guide (Onboarding, Dashboard, Trip Circle & All Profile Features)

> **Application**: `DriverClient` (`T2drive` / `VDrive` Partner App)  
> **Audience**: Product, Engineering, QA, Driver Operations & Support Teams  
> **Monetization Model**: **10x Prepaid Ride-Value Recharge Wallet** (one-time recharges, balance never expires, deducted only upon ride completion; replaces time-bound recurring subscriptions)  
> **Scope**: Single end-to-end production workflow specification covering:
> - **Part A (Steps 1–11)**: New Driver Onboarding (Phone/OTP → Personal Details → Address [Live GPS & Manual] → Documents & Smart Selfie → Video KYC [Queue + Outbound Admin Call] → Driving Test → Final Admin Approval → First 10x Recharge → Crash Recovery)
> - **Part B (Section 12)**: Driver Dashboard Architecture, Tabs, Widgets, Trip Preferences & Online/Offline Controls
> - **Part C (Sections 13–15)**: How to Get Rides, Ride Dispatch & Alert Cards, Complete Live & Round-Trip Circle, and Scheduled Rides
> - **Part D (Section 16)**: All 12 Profile Features One-by-One (Performance, Profile Info / Personal Details, Trusted Contacts / SOS, Recharge Ride Wallet, Ride Wallet 10x, My Wallet, Earnings, Refer & Earn, Ride Activity, Documents, Settings, and Help & Support)
> - **Part E (Section 17)**: Background Services, Push Notifications, Overlay & Session Security

---

## Table of Contents
- **Part A — New Driver Onboarding**
  - [End-to-End New Driver Journey Overview](#end-to-end-new-driver-journey-overview)
  - [Step 1: App Launch, Language & Phone Number Entry (`WelcomeScreen`)](#step-1-app-launch-language--phone-number-entry-welcomescreen)
  - [Step 2: 6-Digit Phone OTP Verification (`OTPScreen`)](#step-2-6-digit-phone-otp-verification-otpscreen)
  - [Step 3: Personal Details Entry (`PersonalDetails`)](#step-3-personal-details-entry-personaldetails)
  - [Step 4: Address Details — Live GPS Location & Manual Entry (`AddressDetails`)](#step-4-address-details--live-gps-location--manual-entry-addressdetails)
  - [Step 5: Platform Walkthrough & Registration Finished Modal (`Onboarding`)](#step-5-platform-walkthrough--registration-finished-modal-onboarding)
  - [Step 6: Document Checklist, Smart Selfie & Document Upload](#step-6-document-checklist-smart-selfie--document-upload)
  - [Step 7: Document Review, Rejection Recovery & Approval](#step-7-document-review-rejection-recovery--approval)
  - [Step 8: Live Video KYC Verification](#step-8-live-video-kyc-verification-videokycwaitingscreen--videokyccallscreen)
  - [Step 9: Guided Video Driving Test](#step-9-guided-video-driving-test)
  - [Step 10: Final Admin Clearance, First 10x Recharge & Going Online](#step-10-final-admin-clearance-first-10x-recharge--going-online)
  - [Step 11: Mid-Onboarding Crash & Restart Recovery Matrix](#step-11-mid-onboarding-crash--restart-recovery-matrix)
- **Part B — Driver Dashboard**
  - [Section 12: Dashboard Layout, Tabs, Widgets & Online Controls](#section-12-dashboard-layout-tabs-widgets--online-controls)
- **Part C — How to Get Rides & Trip Circle**
  - [Section 13: How Drivers Receive, Filter & Accept Rides](#section-13-how-drivers-receive-filter--accept-rides)
  - [Section 14: The Complete Trip Circle (One-Way & Round-Trip)](#section-14-the-complete-trip-circle-one-way--round-trip)
  - [Section 15: Scheduled Rides Flow (`Requests` Tab)](#section-15-scheduled-rides-flow-requests-tab)
- **Part D — All 12 Profile Features (One by One)**
  - [Section 16: Profile Hub & Complete Feature Specifications](#section-16-profile-hub--complete-feature-specifications)
- **Part E — Background Services, Push Notifications, Overlay & Session Security**
  - [Section 17: Real-Time Infrastructure & Background Reliability](#section-17-real-time-infrastructure--background-reliability)

---

## End-to-End New Driver Journey Overview

```mermaid
flowchart TD
    S0[App Launch / SplashScreen] --> S1[1. WelcomeScreen: Language, Mobile, Referral, Terms]
    S1 -->|POST /auth/request-otp| S2[2. OTPScreen: 6-Digit Verification]
    S2 -->|POST /auth/verify-otp| S3[3. PersonalDetails: Name, DOB, Gender, Email, Alt Phone]
    S3 -->|PATCH /drivers/:id| S4[4. AddressDetails: Live GPS Auto-Fill OR Manual Entry]
    S4 -->|PATCH /drivers/:id| S5[5. Onboarding Carousel + Congrats Modal]
    S5 --> S6[6. DocumentScreen: 4 Required + 1 Optional Doc]
    S6 --> S6A[DocumentUploadScreen & SmartSelfieScreen]
    S6A -->|All Required Uploaded -> Submit| S7[7. WaitingForApprovalModal: 10s Polling]
    S7 -->|DOCS_REJECTED| S6
    S7 -->|DOCUMENTS_VERIFIED| S8[8. VerificationSuccessScreen]
    S8 --> S9[9. VideoKYCWaitingScreen / Outbound Call Banner]
    S9 -->|KYC_CALL_ACCEPTED / IN_CALL| S10[10. VideoKYCCallScreen: Live Agora Call]
    S10 -->|REJECTED| S6
    S10 -->|APPROVED / KYC_VERIFIED| S11[11. DrivingTestIntroScreen + Consent]
    S11 --> S12[12. DeviceCompatibilityCheckScreen]
    S12 --> S13[13. LiveDrivingTestScreen: Dual Camera + GPS + 6 Checkpoints]
    S13 --> S14[14. DrivingTestCompletionScreen: MP4 Upload & Score]
    S14 --> S15[15. DrivingTestResultScreen]
    S15 --> S16[16. OnboardingFinalStatusScreen: 15s Admin Poll]
    S16 -->|RETEST_REQUIRED| S12
    S16 -->|APPROVED / ACTIVE| S17[17. DashboardScreen / RechargePlanScreen]
    S17 -->|10x Recharge + Long-Press Go Online| S18[Ready to Accept First Ride]
```

---

## Step 1: App Launch, Language & Phone Number Entry (`WelcomeScreen`)

**Screen**: [WelcomeScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/WelcomeScreen.tsx) (Route: `WelcomeScreen` inside `AuthNavigation`)

### What Happens Automatically on Screen Load
1. Clears any stale Redux user state (`clearUser()`) to guarantee a clean signup session.
2. Fetches the unique hardware `device_id` via `getDeviceId()`.
3. **Android 1-Tap SIM Phone Hint** ([phoneHint.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/phoneHint.ts)): After `350ms`, invokes Google Play Services `PhoneNumberHintModule.requestPhoneNumberHint()`. If the driver selects a SIM number, it auto-fills the 10-digit mobile field; otherwise falls back silently to manual typing.

### Fields, Controls & Validations
| Field / Control | Requirement | Input Rules & Validation | Screen Function |
|---|---|---|---|
| **Language Selector** | Optional (default `en`) | `en` (English), `ta` (Tamil), `hi` (Hindi) | Top header pill; switches UI strings & font scaling immediately via `i18next` |
| **Mobile Number (`+91`)** | **Required** | Numeric keypad (`phone-pad`), strips non-digits, `maxLength: 10`, regex `/^[6-9]\d{9}$/` | Primary driver login/account identifier |
| **Referral Code** | Optional | Auto-uppercased alphanumeric (`A–Z`, `0–9`), `maxLength: 20`; **"Apply"** button validates via `POST /api/drivers/referral/apply` (`min 3 chars`) | Shows `"Applied"` / error message inline; attached to user signup |
| **Terms & Privacy Checkbox** | **Required** | Must be checked before OTP request; links open Terms of Use and Privacy Policy in browser | Records `terms_accepted: true` and `terms_accepted_at` ISO timestamp |
| **Get OTP Button** | Action | Validates mobile, terms checkbox, and initialized `deviceId` | Calls `POST /api/auth/request-otp` (`{ phone_number, role: 'driver', device_id, allow_new_device: true }`) |

### Outcome & Next Step
- On success: stores `phone_number`, `referred_by`, `isExistingUser`, `terms_accepted`, `terms_accepted_at` in Redux and navigates to **`OTPScreen`**.
- On error: displays an alert with the backend error message.

---

## Step 2: 6-Digit Phone OTP Verification (`OTPScreen`)

**Screen**: [OTPScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/OTPScreen.tsx) (Route: `OTPScreen`)

### Screen Functions
- Displays `+91 <phone_number>` with an **Edit (pencil) icon** (`navigation.goBack()` to change number) and a **Help** button (`HelpCenterScreen`).
- **Auto-Verify**: As soon as all `6` digits are entered (`otp.length === 6`), verification triggers automatically without needing to tap the button (can also tap **"Verify & Continue"**).
- **Resend Timer**: `30s` countdown (`RESEND_TIME = 30`). Once `00:00` is reached, **"Didn't receive OTP? Resend OTP"** appears and calls `POST /api/auth/request-otp`.
- **Error & Lockout Handling**:
  - Wrong OTP: horizontal shake animation + error haptic + toast.
  - Too many failures (`'locked'`, `'too many failed'`, `'try again after'`): locks input and displays the **Account Locked** card with a **"Try Again"** reset button.

### Verification & Routing Transition
1. Calls `POST /api/auth/verify-otp` (`{ phone_number, role: 'driver', otp, device_id, allow_new_device: true, referred_by }`).
2. Persists `accessToken` and `refreshToken` in secure Keychain and `driverId` in `AsyncStorage`.
3. Plays a `900ms` green checkmark confirmation animation, then updates Redux `userSlice` (`isLoggedIn: true`, `isOnline: false`, `driverStatus: 'OFFLINE'`).
4. Setting `accessToken` switches `RootNavigation` from `AuthNavigation` to the authenticated stack:
   - **New driver** (`onboarding_status: 'PHONE_VERIFIED'` or unset) → routes to **`PersonalDetailsScreen`**.
   - **Returning driver** → resumes at their exact saved/current onboarding stage or `DashboardScreen`.

---

## Step 3: Personal Details Entry (`PersonalDetails`)

**Screen**: [PersonalDetails.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/PersonalDetails.tsx) (Route: `PersonalDetailsScreen`)  
**Progress Indicator**: Step **2 of 4** (`Mobile Details` ✓ → `Personal Details` • → `Address Details` → `Documents Upload`)

> **Driver Instruction Shown**: *"Please enter your details exactly as per your official documents."*

### Every Field to Enter & Exact Validation Rules
| Order | Field Label | Required? | Input Type & Formatting | Exact Validation Rules |
|---|---|---|---|---|
| **1** | **First Name** | **Yes (`*`)** | Text (`autoCapitalize="words"`), strips anything except `A–Z` / `a–z` (`sanitizeName`), `maxLength: 50` | Must match `/^[A-Za-z]+$/`, minimum `2` characters, maximum `50` characters |
| **2** | **Last Name** | **Yes (`*`)** | Text (`autoCapitalize="words"`), strips anything except `A–Z` / `a–z` (`sanitizeName`), `maxLength: 50` | Must match `/^[A-Za-z]+$/`, minimum `2` characters, maximum `50` characters |
| **3** | **Date of Birth** | **Yes (`*`)** | **Two supported entry modes**:<br>1. **Calendar Picker (default)**: Tap the field/calendar icon to open native spinner (iOS) or calendar dialog (Android), `maximumDate: today`.<br>2. **Manual Typing Mode**: Tap the **pencil (`create-outline`) icon** on the right to type numbers directly; auto-formats as `"DD / MM / YYYY"` (`maxLength: 14`). | Must resolve to a valid calendar date and driver must be **at least 18 years old** (`isAgeValid(dobDate)`). Sent as ISO string (`dobDate.toISOString()`). |
| **4** | **Gender** | **Yes (`*`)** | Radio pill buttons: `Male`, `Female`, `Other` | One option must be selected (sent lowercase: `'male'`, `'female'`, `'other'`) |
| **5** | **Email Address** | No (Optional) | Email keyboard (`autoCapitalize="none"`) | If non-empty, must match `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` |
| **6** | **Alternative Contact Number** | No (Optional) | Numeric keypad (`+91` prefix shown), `maxLength: 10`, strips non-digits | If non-empty:<br>• Must match `/^[6-9][0-9]{9}$/`<br>• **Cannot be the same** as the primary registered mobile number (checked on last 10 digits) |

### Screen Functions & Actions
- **Support Chat Card ("Start Chatting")**: Navigates to `HelpCenterScreen` if the driver needs assistance mid-form.
- **Continue Button Visibility**: The bottom **"Continue"** button **only appears once `isFormValid` is `true`** (all required fields valid + optional fields valid if filled).
- **Submit Action**: Calls `PATCH /api/drivers/${driverId}` with `{ first_name, last_name, full_name, date_of_birth, gender, referred_by, language, alternate_contact, email? }`.
- **Next Transition**: Updates Redux (`onboarding_status: 'PROFILE_COMPLETED'`, `onboarding_step: 2`) and navigates to **`AddressDetails`**.

---

## Step 4: Address Details — Live GPS Location & Manual Entry (`AddressDetails`)

**Screen**: [AddressDetails.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/AddressDetails.tsx) (Route: `AddressDetails`)  
**Location Hook**: [useLocation.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useLocation.ts)  
**Progress Indicator**: Step **3 of 4** (`Mobile Details` ✓ → `Personal Details` ✓ → `Address Details` • → `Documents Upload`)

> **Important Banner Shown**: *"Please make sure the address matches your official documents."*

Drivers can fill their address using **Method A (Live GPS Auto-Fill)**, **Method B (Manual Entry with Autocomplete)**, or **GPS first followed by manual edits** (recommended to add house/flat number or match Aadhaar).

### Method A: Using Live GPS Location ("Use Current Location" Card)
1. Driver taps **"Use Current Location"** (`Use` button at the top of the screen).
2. App requests location permission (`ACCESS_FINE_LOCATION` on Android / `whenInUse` on iOS; on Android 13+, `requestLocationPermission()` also prompts `POST_NOTIFICATIONS`).
   - If denied → shows `"Permission Denied"` alert directing the driver to settings.
3. Calls `Geolocation.getCurrentPosition()` with `enableHighAccuracy: true`, `timeout: 20000`, `maximumAge: 10000` (if timeout/unavailable, automatically falls back to `enableHighAccuracy: false`).
4. Displays the green GPS confirmation banner inside the card: `Location detected: <lat>° N, <lng>° E`.
5. Calls Google Maps Reverse Geocoding (`https://maps.googleapis.com/maps/api/geocode/json?latlng=lat,lng&key=...`) and auto-populates:
   - **Address Line 1 (`street`)**: Built from `street_number`, `route`, `sublocality` (fallback: first segment of `formatted_address`).
   - **City / Town (`city`)**: From `locality`.
   - **District (`district`)**: From `administrative_area_level_2` / `administrative_area_level_3` (fallback: `city`).
   - **State (`stateName`)**: From `administrative_area_level_1`.
   - **PIN Code (`pincode`)**: From `postal_code` (scans secondary geocode results if absent in primary).
6. Driver reviews and edits any field (e.g. adds Flat/House No. in Address Line 1 or Landmark in Address Line 2).

### Method B: Manual Address Entry & Autocomplete Fields
| Order | Field Label | Required? | Input & Autocomplete Behavior | Validation Rules |
|---|---|---|---|---|
| **1** | **Address Line 1** | **Yes (`*`)** | Free text (`autoCapitalize="words"`): *House / Flat / Building, Street* | Non-empty (`street.trim().length > 0`) |
| **2** | **Address Line 2** | No (Optional) | Free text (`autoCapitalize="words"`): *Area, Landmark, Nearby place* | Optional (`landmark` in payload) |
| **3** | **City / Town** | **Yes (`*`)** | Text input; typing `> 1` character shows up to **5 autocomplete suggestions** from `ALL_CITIES` | Non-empty (`city.trim().length > 0`) |
| **4** | **District** | **Yes (`*`)** | Text input; typing `> 1` character shows up to **5 autocomplete suggestions** from `ALL_DISTRICTS` | Non-empty (`district.trim().length > 0`) |
| **5** | **State** | **Yes (`*`)** | Pre-filled default `'Tamil Nadu'`; typing `> 0` chars shows up to **5 autocomplete suggestions** from `ALL_STATES` | Non-empty (`stateName.trim().length > 0`) |
| **6** | **PIN Code** | **Yes (`*`)** | Numeric keypad (`number-pad`), strips non-digits, `maxLength: 6` | Exact **6 digits** (`pincode.trim().length === 6`) |
| *(Fixed)* | *Country* | *Auto* | Fixed to `'India'` in payload | Sent automatically |

### Screen Functions & Submit Transition
- **"Save & Continue"** button stays disabled until all 5 required fields (`street`, `city`, `district`, `stateName`, 6-digit `pincode`) pass validation (invalid submit triggers shake animation + error haptic).
- Calls `PATCH /api/drivers/${driverId}` with `{ address: { street, landmark, city, district, state, country: 'India', pincode }, language }`.
- Updates Redux (`onboarding_status: 'ADDRESS_COMPLETED'`) and after `500ms` **resets the navigation stack** to **`Onboarding`** with `{ showCongrats: true }`.

---

## Step 5: Platform Walkthrough & Registration Finished Modal (`Onboarding`)

**Screen**: [Onboarding.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Onboarding/Onboarding.tsx) (Route: `Onboarding`)

### Screen Functions
1. **Immediate "Registration Finished!" Modal** (triggered by `showCongrats: true`):
   - Message: *"Your profile details are saved. The final step to start earning is to upload your documents for verification."*
   - **"Start Verification"** → closes modal and navigates directly to **`DocumentScreen`**.
   - **"Maybe Later"** → dismisses modal to let the driver read the onboarding slides.
2. **6-Page Auto-Advancing Feature Carousel** (`Page1`–`Page6`):
   - Horizontally swipeable (`8000ms` auto-advance), animated brand header (`T2drive`, `Partner`, `Future`, etc.).
   - [Page3.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Onboarding/pages/Page3.tsx) introduces the **10x Prepaid Recharge Plans** (*10x Ride Value — Instant wallet credit*, *No Hidden Fees*, *Easy Payment*, and *Never Expires — Use balance anytime*).
   - Hardware Back button is disabled (`BackHandler` returns `true`) so the driver cannot accidentally jump back to address/profile forms.
   - Top-right **Help Center** pill navigates to `HelpCenterScreen` / `OnboardingSosScreen`.
   - Bottom CTA **"Verify Documents to Start Earning"** navigates to **`DocumentScreen`**.

---

## Step 6: Document Checklist, Smart Selfie & Document Upload

### 6.1 Document Checklist (`DocumentScreen`)
**Screen**: [DocumentScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/DocumentScreen.tsx) (Route: `DocumentScreen`)  
**Progress Indicator**: Step **4 of 4** (`Documents Upload`), plus a live `%` completion progress bar across the **4 required** documents.

| Order | Document | Backend Type | Required? | Sides Required | Capture Method & Number Input |
|---|---|---|---|---|---|
| **1** | **Profile Selfie** | `profile_selfie` | **Yes** | `front` (1 photo) | Front camera only via **`SmartSelfieScreen`** (no doc number input) |
| **2** | **Driving License** | `driving_license` | **Yes** | `front` & `back` (2 photos) | Scanner / Camera / Gallery + **DL Number** input |
| **3** | **PAN Card** | `pan_card` | **Yes** | `front` (1 photo) | Scanner / Camera / Gallery + **PAN Number** input |
| **4** | **Aadhaar Card** | `aadhaar_card` | **Yes** | `front` & `back` (2 photos) | Scanner / Camera / Gallery + **Aadhaar Number** input |
| **5** | **Police Verification** | `police_verification` | Optional | `front` (1 photo) | Scanner / Camera / Gallery (no doc number input) |

**Screen Functions on `DocumentScreen`**:
- Loads existing documents via `GET /api/drivers/documents/driver/${driverId}` and merges local/remote status (`not uploaded`, `uploaded`/`pending`, `verified`/`approved`, `rejected`).
- Tapping any document row opens **`DocumentUploadScreen`** with `{ doc }`. Tapping an uploaded image thumbnail opens `ImageZoomModal`.
- Bulb icon toggles upload tips (avoid glare, ensure readable text, good lighting).
- Once all 4 required documents show uploaded/pending/verified (`uploadedCount === 4`), the bottom **"Submit Documents"** button activates and calls `POST /api/drivers/documents/submit/${driverId}`, advancing `onboarding_status` to `'DOCS_SUBMITTED'`.

### 6.2 Live Face-Detected Selfie (`SmartSelfieScreen`)
**Screen**: [SmartSelfieScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/SmartSelfieScreen.tsx) (Route: `SmartSelfieScreen`, modal)
- Requests camera permission and opens the **front camera** with an oval face guide overlay.
- Runs real-time face detection (`react-native-vision-camera-face-detector`):
  - `0` faces → *"No face detected"*
  - `> 1` face → *"Ensure only one person is in the frame"*
  - Head tilted (`|yawAngle| > 15°` or `|pitchAngle| > 15°`) → *"Look straight at the camera"*
  - Centered & straight → *"Perfect! Hold still..."* → **auto-captures after 15 consecutive stable frames (~0.5s)** (manual shutter button is also available).
- Shows captured preview with **Retake** or **Confirm** (returns photo path to `DocumentUploadScreen`).

### 6.3 Document Photo Capture, Number Validation & 3-Stage Upload (`DocumentUploadScreen`)
**Screen**: [DocumentUploadScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/DocumentUploadScreen.tsx) (Route: `DocumentUploadScreen`)

1. **Image Capture / Selection**:
   - **Camera (non-selfie)**: Launches `DocumentScanner.scanDocument({ maxNumDocuments: 1, croppedImageQuality: 100 })` for edge-cropped document scans.
   - **Gallery (non-selfie)**: Launches `ImagePicker.openPicker({ cropping: true, compressImageQuality: 0.8, freeStyleCropEnabled: true, forceJpg: true })`.
2. **Document Number Field & Exact Regex Rules**:
   - **Driving Licence Number**: `maxLength: 20` (cleaned `10–18` chars), uppercase, must start with 2-letter state code + 2 digits (`/^[A-Z]{2}[0-9]{2}/`, e.g., `DL-1420110012345` or `TN0120150001234`).
   - **PAN Card Number**: Exact `10` characters uppercase, `/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/` (e.g., `ABCDE1234F`).
   - **Aadhaar Card Number**: Exact `12` digits, auto-formatted `XXXX XXXX XXXX`, cannot start with `0` or `1`, cannot be 12 identical digits (e.g., `111111111111`).
3. **3-Stage Upload & AI/OCR Pipeline on "Continue"**:
   - **Stage 0 (Local Check)**: Verifies image file size is between **`50 KB` and `10 MB`**.
   - **Stage 1 (`uploading`)**: Calls `POST /api/drivers/documents/upload-url/${driverId}` per side (`front`, `back`), then streams JPEG to S3 via XHR `PUT` with progress bar.
   - **Stage 2 (`verifying`)**: Calls `POST /api/drivers/documents/save/${driverId}` with S3 URL(s) and cleaned document number.
   - **Stage 3 (`saving`)**: Updates Redux `user.documents` (and `profile_picture` / `profile_pic_url` if selfie) and navigates back to `DocumentScreen` after `1.5s`.
   - **OCR Rejection Handling**: If backend returns `BLURRY`, `WRONG_DOCUMENT`, `EXPIRED`, or `INSUFFICIENT_TEXT`, `DocumentUploadScreen` clears the uploaded S3 & local images (forcing a clean re-capture) and displays `DocSubmissionResultModal` explaining the issue.

---

## Step 7: Document Review, Rejection Recovery & Approval

### 7.1 Waiting for Admin Review (`WaitingForApprovalModal`)
**Component**: [WaitingForApprovalModal.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/components/WaitingForApprovalModal.tsx) (displayed inside `DocumentScreen`)
- **When `DOCS_SUBMITTED`**:
  - Shows `"Documents Under Review"` (24–48 hours SLA notice), 3-step horizontal timeline (`Document Upload` ✓ → `Under Review` • → `Video KYC`), an auto-swiping carousel explaining checks (`PAN`, `Aadhaar`, `DL`, `Police Verification`, `Selfie`, `Background Check`, `Final Review`), **Refresh** button, and **Chat Now** (`HelpCenterScreen`).
  - Automatically polls `GET /api/drivers/documents/driver/${driverId}` + `syncAuthoritativeDriverProfile` ([profileSync.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/profileSync.ts), which cross-checks `/drivers/me`, `/drivers/onboarding-status`, and `/kyc/video/status`) every **10 seconds** while focused (also reacts immediately to Socket.IO `DOCUMENT_STATUS_UPDATE`).
- **When `DOCS_REJECTED`**:
  - Shows `"Action Required"` with bulleted per-document `rejection_reason` values.
  - Driver taps **"Re-upload Documents"** to dismiss the modal, taps the rejected document row(s) on `DocumentScreen`, uploads corrected photos/numbers, and re-submits (`POST /api/drivers/documents/submit/${driverId}`).

### 7.2 Documents Approved (`VerificationSuccessScreen`)
**Screen**: [VerificationSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VerificationSuccessScreen.tsx) (Route: `VerificationSuccessScreen`)
- Triggered automatically when `onboarding_status` reaches `DOCUMENTS_APPROVED` or `DOCUMENTS_VERIFIED` (also persists `updateOnboardingGate(driverId, { inOnboarding: true, docsVerified: true })` so subsequent Video KYC and Driving Test stages cannot be skipped).
- Displays the verified documents checklist, date verified, and next-step banner (`"Documents Approved! Next step: Complete a quick live Video KYC verification with our officer."`).
- Primary CTA **"Start Video KYC Verification"** resets the stack to **`VideoKYCWaitingScreen`** (or if KYC is already verified, displays **"Start Guided Driving Test"** → `DrivingTestIntroScreen`).

---

## Step 8: Live Video KYC Verification (`VideoKYCWaitingScreen` → `VideoKYCCallScreen`)

### 8.1 Driver-Initiated Waiting Room, Auto-Retry & Scheduling (`VideoKYCWaitingScreen`)
**Screen**: [VideoKYCWaitingScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VideoKYCWaitingScreen.tsx) (Route: `VideoKYCWaitingScreen`)

1. **Permission Check**: Requests Camera + Microphone (`requestVideoKycPermissions()`). Denial prompts Settings or returns to `VerificationSuccessScreen`.
2. **5-Phase Queue State Machine**:
   - **Phase 1 — `INITIAL_WAIT` (`60s` countdown, Attempt 1 of 2)**: Checks `GET /api/kyc/video/status/${driverId}`; if no active call, calls `POST /api/kyc/video/request/${driverId}` and emits `KYC_REQUEST_VIDEO` over Socket.IO.
   - **Phase 2 — `AUTO_RETRY` (`60s` countdown, Attempt 2 of 2)**: Automatically triggered if Attempt 1 times out at `00:00`; calls `POST /api/kyc/video/retry/${sessionId}` + `KYC_REQUEST_RETRY`.
   - **Phase 3 — `DECISION_CHOICE`**: Shown if Attempt 2 also times out. Driver chooses:
     - **Schedule Video KYC** → `PENDING_SCHEDULING` (`POST /api/kyc/video/timeout-to-schedule/${sessionId}`)
     - **Retry Live Call (1 min)** → re-enters `AUTO_RETRY`
   - **Phase 4 — `PENDING_SCHEDULING`**: Waits for admin to assign a slot (`KYC_APPOINTMENT_SCHEDULED` socket or 2.5s poll).
   - **Phase 5 — `SCHEDULED`**: Shows appointment date, slot window, and officer name. The **Join Call** button activates **5 minutes before `startTime` until `endTime`**.
3. **Live Dispatch**: Polls `GET /api/kyc/video/status/${driverId}` every **2.5s** and listens to `KYC_CALL_ACCEPTED`. When `IN_CALL`, navigates to **`VideoKYCCallScreen`** with `{ sessionId, channelName, token, uid, adminName }`.
4. **Cancel / Back**: Prompts confirmation, calls `POST /api/kyc/video/cancel/${sessionId}`, and reverts status to `DOCUMENTS_VERIFIED`.

### 8.2 Admin-Initiated Outbound Video KYC Call (`VideoKycIncomingCallBanner`)
**Component**: [VideoKycIncomingCallBanner.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Components/VideoKycIncomingCallBanner.tsx) (mounted globally in [App.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/App.tsx))
- Admins can also call the driver directly after document verification, even if the driver left `VideoKYCWaitingScreen`.
- **Arrival Channels**:
  - **Foreground**: Socket.IO `DRIVER_INCOMING_VIDEO_KYC` or FCM `VIDEO_KYC_INCOMING_CALL` opens the animated top call banner with `incoming.mp3` ringtone, vibration, and a `45s` countdown (`DEFAULT_TIMEOUT_SEC`).
  - **Background / Quit**: FCM `VIDEO_KYC_INCOMING_CALL` renders an ongoing full-screen Notifee notification (`video_kyc_calls_v2` channel) with **Accept** (`kyc_accept`) and **Decline** (`kyc_decline`) action buttons; tapping **Decline** triggers a headless `POST /api/kyc/video/driver-decline/${sessionId}`.
  - **Cold-Start Recovery**: Checks `consumeInitialKycCall()`, `notifee.getInitialNotification()`, and `GET /api/kyc/video/status/${driverId}` for any active `RINGING` session.
- **Accepting the Call**: Checks Camera/Mic permissions, calls `POST /api/kyc/video/driver-accept/${sessionId}`, sets `onboarding_status: 'VIDEO_KYC_IN_PROGRESS'`, and navigates to **`VideoKYCCallScreen`**.

### 8.3 Live Video Call (`VideoKYCCallScreen`)
**Screen**: [VideoKYCCallScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Auth/VideoKYCCallScreen.tsx) (Route: `VideoKYCCallScreen`, swipe-back disabled)
- Connects to Agora RTC (`AGORA_APP_ID`) as broadcaster and emits `KYC_DRIVER_JOINED` (restores session via `GET /api/kyc/video/status/${driverId}` on cold start).
- **Driver Call Controls**: Flip front/rear camera, toggle rear flashlight/torch, mute/unmute microphone, and End Call (confirms and reverts to `VerificationSuccessScreen`).
- **Officer Prompts & Final Verdict**:
  - `KYC_ADMIN_PROMPT`: Displays a 6-second instruction banner (e.g., show original DL/PAN/face to camera).
  - `KYC_RESULT`:
    - **`APPROVED`**: Calls `updateOnboardingGate(driverId, { kycVerified: true })`, shows success modal for `3s`, updates `onboarding_status: 'KYC_VERIFIED'`, and resets stack to **`DrivingTestIntroScreen`**.
    - **`REJECTED`**: Updates `onboarding_status: 'DOCS_REJECTED'`, displays remarks, and routes back to **`DocumentScreen`** for re-upload.

---

## Step 9: Guided Video Driving Test

### 9.1 Driving Test Guidelines & Consent (`DrivingTestIntroScreen`)
**Screen**: [DrivingTestIntroScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DrivingTestIntroScreen.tsx)
- Checks `GET /api/driving-test/eligibility/${driverId}`, explains dashboard phone mounting, simultaneous front/rear video recording, voice-guided route prompts, and safety rules.
- Driver must check the **consent checkbox** before **"Check Device & Continue"** unlocks navigation to **`DeviceCompatibilityCheckScreen`**.

### 9.2 Hardware & Sensor Readiness Check (`DeviceCompatibilityCheckScreen`)
**Screen**: [DeviceCompatibilityCheckScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DeviceCompatibilityCheckScreen.tsx)
- Calls `DualCameraService.checkCompatibility()` ([DualCameraService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/DualCameraService.ts)):
  - **Blocking Checks (`canProceed`)**: Front Camera present, Rear Camera present, GPS Enabled, Free Internal Storage **`>= 800 MB`**.
  - **Warning-Only Checks**: Concurrent Dual-Camera support (Android falls back gracefully if unsupported) and Battery Level (`>= 20%` or charging).

### 9.3 Live Recorded Driving Assessment (`LiveDrivingTestScreen`)
**Screen**: [LiveDrivingTestScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/LiveDrivingTestScreen.tsx) (swipe-back disabled)
1. **Session Start**: Fetches assigned route (`GET /api/driving-test/routes/assigned/${driverId}`), calls `POST /api/driving-test/start`, persists `ACTIVE_DRIVING_TEST_SESSION` to `AsyncStorage` (for crash/restart recovery), and sets `onboarding_status: 'DRIVING_TEST_IN_PROGRESS'`.
2. **Dual-Camera Recording**:
   - **Android**: Native `DualCameraModule` records rear + front MP4 streams simultaneously with a draggable/minimizable PiP preview (`PIP_CAMERA_POSITION` saved).
   - **iOS**: `react-native-vision-camera` records front MP4 stream in PiP.
3. **Guided Checkpoints, Voice & Telemetry**:
   - Speaks turn-by-turn voice instructions (`en` / `ta`) via `VoiceGuidanceService` (`react-native-tts`).
   - Driver completes **6 sequential checkpoints**: `START` → `LEFT_TURN` → `TRAFFIC_SIGNAL` (5s stop) → `RIGHT_TURN` → `REVERSE_PARK` (10s stop) → `DESTINATION`, reporting each to `POST /api/driving-test/checkpoint`.
   - `DrivingTelemetryService` watches GPS (`1m` / `1s`), detects `HARSH_BRAKE` (`>= 15 km/h` speed drop in `0.5–2s` from `> 20 km/h`), `RAPID_ACCEL` (`>= +18 km/h`), `OVERSPEED` (`> limit + 6 km/h`), and `GPS_LOST`, flushing batches every `5s` to `POST /api/driving-test/telemetry`.
4. **Finish / Abort**:
   - Reaching the 6th checkpoint (`+2s` delay) stops cameras, stores `PENDING_DRIVING_TEST_COMPLETION` in `AsyncStorage`, and transitions to **`DrivingTestCompletionScreen`**.
   - Emergency Abort cancels recording and returns to `DrivingTestIntroScreen`.

### 9.4 Video Upload, Scoring & Result (`DrivingTestCompletionScreen` → `DrivingTestResultScreen`)
- **[DrivingTestCompletionScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DrivingTestCompletionScreen.tsx)**:
  - Requests upload URLs (`POST /api/driving-test/recordings/upload-url`), uploads `REAR` and `FRONT` MP4s to S3, registers segments (`POST /api/driving-test/recordings/segment`), deletes local MP4 files to reclaim storage, and calls `POST /api/driving-test/complete`.
  - Supports **per-track retry** on network drop without re-uploading an already completed video track.
  - Updates `updateOnboardingGate(driverId, { drivingTestCompleted: true })`, sets `onboarding_status` to `'DRIVING_TEST_RETEST_REQUIRED'` or `'DRIVING_TEST_PENDING_APPROVAL'`, and transitions to **`DrivingTestResultScreen`**.
- **[DrivingTestResultScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/DrivingTestResultScreen.tsx)**:
  - Shows score breakdown:
    - **`>= 80`**: Recommended for Approval
    - **`60 – 79`**: Manual Admin Review
    - **`< 60`**: Retest Recommended (shows **"Retake Driving Test"** button → `DeviceCompatibilityCheckScreen`)
  - Primary CTA: **"View Final Onboarding Status"** → **`OnboardingFinalStatusScreen`**.

---

## Step 10: Final Admin Clearance, First 10x Recharge & Going Online

### 10.1 Final Admin Approval (`OnboardingFinalStatusScreen`)
**Screen**: [OnboardingFinalStatusScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/DrivingTest/OnboardingFinalStatusScreen.tsx)
- Polls `GET /api/drivers/onboarding-status/${driverId}` every **15 seconds** while status is `PENDING_ADMIN_APPROVAL` and summarizes all completed onboarding stages (Registration, Document KYC, Video KYC, Practical Driving Test + Report link, Final Admin Clearance).
- **Possible Outcomes**:
  - **`APPROVED` / `ACTIVE` / `ONBOARDING_COMPLETED`**: Persists `updateOnboardingGate(driverId, { finalApproved: true })`, dispatches `setUser({ onboarding_status: 'ACTIVE', status: 'active', onboarding_completed: true })`, and presents two actions:
    1. **"Go to Driver Dashboard"** → resets stack to **`DashboardScreen`**.
    2. **"Recharge Ride Wallet"** → resets stack to `[DashboardScreen, RechargePlanScreen]`.
  - **`RETEST_REQUIRED`**: Shows **"Retake Driving Test"** → `DeviceCompatibilityCheckScreen`.
  - **`REJECTED`**: Shows **"Contact Partner Support"** → `HelpCenterScreen`.

### 10.2 First Ride-Value Wallet Recharge (`RechargePlanScreen` / `SubscriptionPlanScreen.tsx`)
**Screens**: [SubscriptionPlanScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SubscriptionPlanScreen.tsx) (Route: `RechargePlanScreen`), [RechargeSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RechargeSuccessScreen.tsx)
- **Why Required**: Drivers operate on a **10x Prepaid Ride-Value Wallet** instead of recurring subscriptions. On `DashboardScreen`, attempting to go online or accept a ride with `available_balance < min_required_balance` (default `₹1`) prompts `"Insufficient Ride Balance"` with a **"Recharge Now"** button routing to **`RechargePlanScreen`**.
- **How 10x Recharge Works**:
  1. Fetches backend-configured recharge tiers (`GET /api/recharge-plans`, e.g., pay `₹100` → receive `₹1,000` Ride Value; default selection `₹100`) and current wallet summary (`GET /api/wallet/summary`).
  2. **Optional Promo / Referral Bonus**: Displays available promo chips (`GET /api/promos/available`) or manual uppercase input validated via `POST /api/promos/validate` (`{ code, amount: selectedPlan.ride_value }`) to add extra Ride Value (`bonusRideValue`).
  3. **One-Time Razorpay Payment**: Generates an idempotency key (`generateIdempotencyKey('rch')`), calls `POST /api/wallet/recharge/create-order` (`{ plan_id, idempotency_key, promo_code? }`), opens `RazorpayCheckout.open(...)`, and verifies via `POST /api/wallet/recharge/verify`.
  4. **Anti-Double-Charge Recovery**: If verification returns `PENDING` or encounters a network/5xx error after Razorpay succeeded, opens the **Verification Pending** recovery modal (`Check Status & Verify` checks `GET /api/wallet/recharge/status/:orderId` first before retrying verification).
  5. **Completion**: Navigates to **`RechargeSuccessScreen`** showing credited 10x ride value, promo bonus, updated balance, reference ID, and PDF receipt download (`RNPrint`).
- **Key Guarantees**: Credited ride value **never expires**, has **no auto-renewal**, is **non-refundable**, and is **deducted only after successful ride completion**.

### 10.3 Going Online for the First Ride (`DashboardScreen`)
**Screens**: [Dashboard/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/index.tsx), [DriverTabs.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/DriverTabs.tsx)
1. Driver **long-presses** the center **`Go Online`** (`PowerAction`) tab button (short tap prompts a reminder to long-press).
2. System verifies:
   - Ride-Value Wallet balance (`walletSummary.available_balance >= walletSummary.min_required_balance` from `GET /api/wallet/summary`).
   - Location permission (`ACCESS_FINE_LOCATION`).
   - Android Floating Overlay permission (`SYSTEM_ALERT_WINDOW`) & Battery Optimization exemption (`BatteryOptimizationModal`).
3. Calls `POST /api/drivers/${driverId}/go-online`, uploads/verifies FCM push token, connects `socketService`, starts foreground/background GPS tracking (`useLocationTracker` + `backgroundLocationService`), and plays `goonline.mp3`.
4. **Driver is now LIVE** and immediately receives incoming broadcasts (`RideAlertCard` / `CompactRideAlertCard`), exclusive assignments (`AssignedRideCard`), and can accept upcoming bookings in **`ScheduledRides`** (`Requests` tab).

---

## Step 11: Mid-Onboarding Crash & Restart Recovery Matrix

If a new driver closes the app, loses battery, or kills the process at any point during onboarding, [useAuthBootstrap.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useAuthBootstrap.ts), [RootNavigation.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/RootNavigation.tsx), and [onboardingNavigation.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/onboardingNavigation.ts) automatically resume them at the exact right stage on next launch—and enforce `ONBOARDING_STAGE_GATE_V1` + `resolveProfileOnboardingState()` so premature backend `ACTIVE` flags cannot skip Video KYC or the Driving Test:

| Saved `onboarding_status` | Stage Key | Restored Root Screen (+ Allowed Sub-Screens) |
|---|---|---|
| *(No token)* | `UNAUTHENTICATED` | `WelcomeScreen` |
| `PHONE_VERIFIED` (or empty) | `PERSONAL_DETAILS` | `PersonalDetailsScreen` |
| `PROFILE_COMPLETED` | `ADDRESS_DETAILS` | `AddressDetails` |
| `ADDRESS_COMPLETED` | `PRE_DOCS` | `Onboarding` (or `DocumentScreen` if any doc exists) |
| `DOCS_UPLOADING` / `DOCS_REJECTED` | `DOCS_UPLOAD` | `DocumentScreen` (or `[DocumentScreen, DocumentUploadScreen]` if valid `doc` param saved) |
| `DOCS_SUBMITTED` | `DOCS_WAITING` | `DocumentScreen` (auto-opens `WaitingForApprovalModal`) |
| `DOCUMENTS_APPROVED` / `DOCUMENTS_VERIFIED` | `DOCS_VERIFIED` | `VerificationSuccessScreen` |
| `VIDEO_KYC_WAITING` / `REQUESTED` / `RETRYING` / `PENDING_SCHEDULING` / `SCHEDULED` | `VIDEO_KYC_WAITING` | `VideoKYCWaitingScreen` |
| `VIDEO_KYC_IN_PROGRESS` | `VIDEO_KYC_CALL` | `VideoKYCCallScreen` (rehydrates active Agora session via API) |
| `KYC_VERIFIED` / `DRIVING_TEST_INTRO` / `DRIVING_TEST_ELIGIBLE` | `DRIVING_TEST_INTRO` | `DrivingTestIntroScreen` (or saved `DeviceCompatibilityCheckScreen`) |
| `DRIVING_TEST_IN_PROGRESS` | `DRIVING_TEST_IN_PROGRESS` | `DrivingTestCompletionScreen` (if `PENDING_DRIVING_TEST_COMPLETION` exists), else `LiveDrivingTestScreen` (resumes `ACTIVE_DRIVING_TEST_SESSION`) |
| `DRIVING_TEST_SUBMITTED` / `DRIVING_TEST_PENDING_APPROVAL` / `DRIVING_TEST_RETEST_REQUIRED` | `DRIVING_TEST_POST` | `OnboardingFinalStatusScreen` (or `DrivingTestResultScreen`) |
| `ACTIVE` / `ONBOARDING_COMPLETED` | `ACTIVE` | `DashboardScreen` (`DriverTabs`, or restored active sub-screen from `LAST_APP_ROUTE_V1`) |
| `user.status === 'blocked' \| 'suspended'` | `BLOCKED` | `BlockedScreen` (overrides all stages) |

---

# Part B: Driver Dashboard Architecture & How It Works

## Section 12: Dashboard Layout, Tabs, Widgets & Online Controls

Once onboarding is approved (`ACTIVE` / `ONBOARDING_COMPLETED`), the driver lands on the main **5-Tab Bottom Navigator** ([DriverTabs.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Navigations/DriverTabs.tsx)) with **`Home`** (`DriverDashboard`) as the default tab.

### 12.1 Bottom Navigation Bar (`DriverTabs`)
| Tab | Mounted Screen | Background Polling / Event Behavior |
|---|---|---|
| **Home** | `DashBoardScreen` ([Dashboard/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/index.tsx)) | Primary operational hub: live earnings, 10x Ride Wallet card, GPS map, incoming ride alerts, active trip recovery banner |
| **Requests** | `ScheduledRidesScreen` ([ScheduledRidesScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ScheduledRidesScreen.tsx)) | Polls `GET /api/trips/all?booking_type=SCHEDULED` every **`30s`** while driver is authenticated to show the badge dot when open scheduled rides exist |
| **PowerAction** *(Center Floating Button)* | `CustomTabBarButton` (intercepts `tabPress`) | **Short tap** shows a prompt requiring a long press; **Long-press** emits `DeviceEventEmitter.emit('executeOfflineToggle')` to toggle **Go Online / Go Offline** safely |
| **Earnings** | `EarningsScreen` ([EarningsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/EarningsScreen.tsx)) | Revenue summary, charts, wallet balance & transaction breakdown |
| **Profile** | `ProfileScreen` ([Profile/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/index.tsx)) | Driver stats, banner picker, and entry point to all 12 account modules |

### 12.2 Dashboard Data Sync & Focus Refresh
On mount and every time `DriverDashboard` gains focus (`useFocusEffect`) or pulls to refresh (`RefreshControl`), it fetches/refreshes:
- `GET /api/wallet/summary` & `GET /api/wallet/transactions?limit=5` (10x Ride-Value Wallet balance, credited/consumed totals, and ledger entries)
- `GET /api/drivers/today-overview/:driverId` (today's earnings, rides, online minutes, trends)
- `GET /api/drivers/earnings/:driverId/summary` & `GET /api/drivers/activity/:driverId` (today's + all-time 1,000-ride history for dynamic rating)
- `GET /api/drivers/wallet/:driverId/transactions?limit=5` (legacy cash/top-up wallet credits)
- `GET /api/drivers/performance/:driverId?period=today`
- `GET /api/trips/all?booking_type=SCHEDULED` (polled every `30s` for `UpcomingAcceptedRide`)

### 12.3 Dashboard Screen Components (Exact Top-to-Bottom Order)
1. **Onboarding Verification Guard**: If `user` exists and `!isOnboardingCompleted(user)`, immediately resets navigation to `getOnboardingStageRoute(user)` so unverified drivers cannot operate on the dashboard.
2. **Fixed Profile Header (`DashboardProfileHeader`)**:
   - Displays driver greeting, avatar (`user.profile_picture`), live online pulse indicator, and **10x Ride Wallet balance pill** (`₹<available_balance>`).
   - Avatar/name tap → `Profile` tab; Gear icon → opens `SettingsModal`.
3. **Location Error Floating Banner**:
   - Shown immediately below the header whenever `isOnline && locationError` (alerts the driver to enable GPS or grant location access).
4. **`TodayOverview` Card**:
   - Blue gradient summary card displaying:
     - **Today's Earnings** (`₹`, tap → `EarningsScreen`)
     - **Completed Rides** (count, tap → `RideActivityScreen`)
     - **Live Online Timer** (`Xh Ym Zs` with pulsing indicator, synced from backend `onlineMinutes` + live 1s tick when online)
     - **Average Rating** (dynamically calculated via `calculateAverageRating(allHistory)` falling back to `user.rating`)
     - **Trend Badges** (`earningsTrend`, `ridesTrend`, `onlineTrend`, `ratingTrend`) and `"View All"` link → `EarningsScreen`.
5. **`ActiveRideBanner` (Sticky Recovery Banner)**:
   - Visible whenever `currentRide` exists (except terminal `COMPLETED`/`CANCELLED`/`MID_CANCELLED` or unstarted `ACCEPTED` scheduled rides).
   - Maps `trip_status` directly to the active trip screen (`ARRIVING`/`ACCEPTED` → `PickupMapScreen`, `ARRIVED` → `PickupOTPScreen`, `VERIFICATION_PENDING` → `VehicleVerificationScreen`, `LIVE`/`STARTED`/`ON_TRIP` → `DropMapScreen` or `ReturnTripMapScreen`, `WAITING`/`DAY_HALT` → `WaitingScreen`, `RETURN_STARTED` → `ReturnTripMapScreen`, `DESTINATION_REACHED`/`RETURN_REACHED` → `PaymentCollectionScreen`).
   - Exposes **Chat**, **Call**, and **Open** quick buttons.
6. **`QuickActions` Strip**:
   - Horizontal shortcut bar routing to: **Ride Activity** (`RideActivityScreen`), **Performance** (`DriverPerformanceScreen`), **Profile** (`ProfileDetailsScreen`), **Recharge 10x** (`RechargePlanScreen`), **Ride Wallet** (`RideWalletScreen`), and **My Wallet** (`WalletScreen`).
7. **`DashboardMap` (`useDashboardMap`)**:
   - Embedded Google Map (`MapView`, `PROVIDER_GOOGLE`). Fetches initial GPS on mount (even offline), starts `watchLocation` when online, reverse-geocodes address when coordinates shift `> 0.0005`, renders animated `PulseRadar` when online, and provides `"Go to Map"` to open external maps.
8. **`UpcomingAcceptedRide`**:
   - Displays the soonest `ACCEPTED` / `ARRIVING` scheduled ride matching `myAcceptedRideId`, straight-line distance to pickup, `"View All"` → `ScheduledRides`, and `"Navigate"` confirmation dialog → `PickupMapScreen`.
9. **`DashboardActionCards`**:
   - Two side-by-side cards: **"Stay Safe"** (cycles driver safety reminders) and **"Complete Profile"** (SVG completion percentage ring from `calculateCompletion(user)` → `ProfileDetailsScreen`).
10. **`RechargeCard` ([SubscriptionCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/SubscriptionCard.tsx))**:
    - Displays the 10x Ride-Value Wallet card with a dynamic gradient (**Green** when healthy, **Amber** when `<= low_balance_threshold`, **Red** when `₹0`).
    - Shows `Available Ride Balance`, `Never Expires` & `10x Ride Value` pills, low-balance / empty-wallet alert row (tap → `RechargePlanScreen`), `Total Credited` vs `Ride Consumed` stats, `"Recharge"` CTA (`RechargePlanScreen`), and `"Ride Wallet"` footer link (`RideWalletScreen`).
11. **`RecentActivity`**:
    - Unified feed merging the top 5 latest items across completed/recent rides, 10x Ride Wallet credits/deductions, and legacy wallet credits.

### 12.4 Dashboard Modals & Controls
- **Trip Preferences (`SettingsModal`)**:
  - `Local` is locked `true`.
  - `Outstation`, `Round Trip`, and `One Way` switches are all unlocked and persisted in Redux `user.tripPreferences` (filtering live broadcasts in `useRideFeed`).
  - On Android, checks `notifee.isBatteryOptimizationEnabled()` and shows a warning card to disable battery optimization.
- **Battery Optimization Prompt (`BatteryOptimizationModal`)**: Opens `android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS`.
- **Verification Success Modal (`VerificationSuccessModal`)**: Opens if `route.params.showVerificationSuccess` is passed.
- **Rating Received Modal (`RatingReceivedModal`)**: Opens automatically when Socket.IO receives `TRIP_RATED`, displaying the rider's star rating and feedback comment.

---

# Part C: How to Get Rides & The Complete Trip Circle

## Section 13: How Drivers Receive & Accept Rides

### 13.1 Prerequisites to Receive Live Rides
1. Driver account is `ACTIVE` (`onboarding_completed: true`, not `blocked`/`suspended`).
2. Driver has **Sufficient Ride-Value Wallet Balance** (`walletSummary.available_balance >= walletSummary.min_required_balance`, default `₹1`, fetched via `GET /api/wallet/summary`). Attempting to go online below the minimum opens `"Insufficient Ride Balance"` with a `"Recharge Now"` CTA → `RechargePlanScreen`.
3. Driver **long-presses** the center **`Go Online`** button:
   - Passes Android battery optimization & overlay checks.
   - Calls `POST /api/drivers/${driverId}/go-online` (backend also enforces wallet eligibility).
   - Uploads FCM token, connects `socketService`, starts `useLocationTracker` (`idle` mode: `20m` filter / `30s` heartbeat) + `backgroundLocationService`, and plays `goonline.mp3`.

### 13.2 Ride Arrival Channels & Queue Rules (`useRideFeed`)
Incoming rides reach the driver through three coordinated channels:
1. **Live Socket.IO**: `NEW_TRIP_REQUEST` (radius broadcast) and `TRIP_ASSIGNED` (direct exclusive assignment).
2. **Push Notifications**: Background/quit Android displays full-screen `CustomNotificationModule` (`VIEW RIDE` button + distance + fare). Tapping injects the verified ride (`GET /api/trips/bytripid/${tripId}`).
3. **App Resume / Reconnect Sync**: Calls `GET /api/trips/all` to recover active assignments or fresh broadcasts (`< 20s` old).

**Filtering & Queue Logic**:
- **Scheduled Overlap Protection**: Live broadcasts are automatically suppressed if the driver has an accepted `SCHEDULED` ride starting within `-1h` to `+24h`.
- **Trip Preferences Filter**: Live broadcasts (not direct assignments) are filtered against `user.tripPreferences` (`outstation`, `roundTrip`, `oneWay`).
- **Queue Cap & Ordering**: Up to `5` requests can queue, with **`ASSIGNED` rides pinned on top**, sorted by descending remaining seconds.

### 13.3 Ride Alert Cards & Accept/Decline Mechanics
| Card Component | Trigger Condition | Displayed Details & Calculations | Audio, Vibration & Timer | Action Outcomes |
|---|---|---|---|---|
| **`AssignedRideCard`** ([AssignedRideCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/AssignedRideCard.tsx)) | `trip_status` is `ASSIGNED`, `TRIP_ASSIGNED`, or `ASSIGNED_RIDE` | Indigo `"EXCLUSIVE ASSIGNMENT"` pulsing badge, trip type badge (`OUTSTATION ROUND TRIP`, `RENTAL`, etc.), pickup/drop, fare, passenger info | Plays `incoming.mp3` loop (`noVibrate` supported); **no expiry timer** | **Accept** → `POST /trips/:id/accept`<br>**Decline? → Pass** (2-step) → `POST /trips/:id/skip` |
| **`RideAlertCard`** ([RideAlertCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/RideAlertCard.tsx)) | `rideQueue.length === 1` (live broadcast) | `"LIVE RIDE REQUEST"` badge, `PICKUP` & `DROP`, `Estimated Fare`, ride type + `package_hours`. **Round-Trip doubling**: multiplies `trip_distance` and `trip_time` by **`2x`** when `ROUND_TRIP` or `OUTSTATION_ROUND_TRIP` | `incoming.mp3` loop + `Vibration.vibrate([400, 600, 400], true)` (unless `noVibrate`); countdown (`item.remaining \|\| 28`s) | **Accept** → `POST /trips/:id/accept`<br>**Manual Decline** → `POST /trips/:id/skip` + local blocklist<br>**Auto-Expire (`0s`)** → local removal only (allows wider-radius re-broadcast) |
| **`CompactRideAlertCard`** ([CompactRideAlertCard.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Dashboard/dashComponents/CompactRideAlertCard.tsx)) | `rideQueue.length > 1` (multiple live broadcasts) | Compact 2-column layout showing vehicle icon, ride type, `"4 Seater"`, fare, **`To Pickup: X km • Y mins`**, **`Trip Total: X km • Y mins`** (`2x` for round trips), split main/sub pickup & drop addresses | Same `incoming.mp3` loop, vibration, and per-card countdown (`item.remaining \|\| 28`s) | Independent **Accept** / **Decline** / **Auto-Expire** per card |

### 13.4 Post-Accept Handoff
- If `POST /api/trips/${tripId}/accept` rejects with a balance/wallet/recharge error, Dashboard shows `"Insufficient Ride Balance"` with **"Recharge Now"** → `RechargePlanScreen`.
- **If Live Ride**: Sets `driverStatus = 'ON_TRIP'` and opens the **"Start Heading to Pickup?"** bottom sheet → tapping **Confirm** calls `POST /api/trips/${tripId}/arriving`, updates Redux `currentRide` (`ARRIVING`), and navigates to **`PickupMapScreen`**.
- **If Scheduled Ride**: Sets `driverStatus = 'HAS_UPCOMING_SCHEDULED'`, refreshes scheduled rides, and shows `"Ride Scheduled!"` modal.

---

## Section 14: The Complete Trip Circle (One-Way & Round-Trip)

```mermaid
flowchart TD
    A[Ride Accepted -> Confirm Heading to Pickup] -->|POST /trips/:id/arriving| B[1. PickupMapScreen: En Route to Pickup]
    B -->|Within 50m Voice Alert -> Swipe Arrived -> POST /arrived| C[2. PickupOTPScreen: Enter 4-Digit Rider OTP]
    C -->|OTP Matches -> VERIFICATION_PENDING| D[3. VehicleVerificationScreen: 1 Selfie + 4 Car Photos]
    D -->|S3 Upload -> Submit -> Poll/Socket Approved -> POST /start| E[4. DropMapScreen: Trip In Progress]
    E -->|One-Way: Swipe Reached -> POST /destination-reached| H[7. PaymentCollectionScreen: Fare + CASH/UPI + Rating]
    E -->|Round-Trip: Swipe Reached -> POST /waiting| F[5. WaitingScreen: Live Wait Timer & Optional Day Halt]
    F -->|Swipe Start Return -> POST /return-start| G[6. ReturnTripMapScreen: Navigate Back to Return/Pickup]
    G -->|Swipe Reached -> POST /return-reached| H
    H -->|End Trip -> POST /trips/:id/complete| I[8. Trip Completed -> Deducts Ride Wallet -> 5s Redirect to Dashboard]
```

### Step-by-Step Trip Circle Execution

1. **Step 1 — En Route to Pickup ([PickupMapScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PickupMapScreen.tsx))**:
   - Joins socket room `trip_${tripId}`, emits `DRIVER_HEADING_TO_PICKUP` (`EN_ROUTE`), and switches location tracking to **`moving`** mode (`10m` filter / `20s` heartbeat; snaps marker to `MapViewDirections` polyline and emits `updateDriverLocation`).
   - Within **`50m` (`0.05km`)**: bottom sheet auto-expands and voice guidance announces arrival.
   - Driver swipes **"Reached Pickup"** (if `> 0.5km` away, shows `"Wait! You are still far..."` confirmation guard) → calls `POST /api/trips/${tripId}/arrived` → navigates to **`PickupOTPScreen`**.
   - *Crash recovery*: If app restarts on `ARRIVED` and `otp_verified_${tripId}` is already `'true'`, jumps straight to `VehicleVerificationScreen`.

2. **Step 2 — Rider OTP Verification ([PickupOTPScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PickupOTPScreen.tsx))**:
   - Driver collects the 4-digit OTP from the passenger and enters it.
   - Wrong OTP triggers shake animation + error haptic.
   - Matching OTP stores `otp_verified_${tripId} = 'true'`, sets `trip_status: 'VERIFICATION_PENDING'`, and navigates to **`VehicleVerificationScreen`**.
   - Includes quick rider **Chat**, **Call**, **Google Maps**, **Share Trip**, **Help**, and **Cancel** options.

3. **Step 3 — Pre-Trip Vehicle & Driver Verification ([VehicleVerificationScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/VehicleVerificationScreen.tsx))**:
   - States: `COLLECTING` → `VERIFYING` → `APPROVED` / `REJECTED`.
   - Driver captures **5 photos**:
     1. **Driver Selfie** (`SmartSelfieScreen` face detection)
     2. **Car Front**
     3. **Car Back**
     4. **Car Left Side**
     5. **Car Right Side** (captured sequentially via `SequentialCameraModal` or individually)
   - Uploads all 5 photos to S3 and calls `POST /api/drivers/trip-verification/submit/${driverId}`.
   - Listens to socket events (`TRIP_VERIFICATION_APPROVED`, `TRIP_VERIFICATION_REJECTED`) AND polls `GET /api/drivers/trip-verification/status/${driverId}` every **`3s`**.
   - If **Rejected**: clears only the rejected photo(s), displays remarks, and returns to `COLLECTING`.
   - If **Approved**: automatically calls `POST /api/trips/${tripId}/start` (`STARTED`) and navigates to **`DropMapScreen`**.

4. **Step 4 — Trip In Progress / En Route to Drop ([DropMapScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/DropMapScreen.tsx))**:
   - Streams snapped GPS coordinates along `MapViewDirections` to `drop_lat, drop_lng`.
   - Within **`50m`**: speaks drop arrival alert and fires local Notifee notification (`trip_alerts`).
   - Driver swipes **"Reached Destination"** (`> 0.5km` guard):
     - **One-Way / Outstation One-Way**: Calls `POST /api/trips/${tripId}/destination-reached` → goes directly to **`PaymentCollectionScreen`**.
     - **Round-Trip / Outstation Round-Trip**: Calls `POST /api/trips/${tripId}/waiting` → goes to **`WaitingScreen`**.

5. **Step 5 — Destination Waiting & Day Halt *(Round-Trip Only)* ([WaitingScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/WaitingScreen.tsx))**:
   - Tracks continuous waiting duration anchored to server `wait_started_at` (or `@waiting_start_${trip_id}` in `AsyncStorage` across restarts).
   - **Outstation Day Halt Toggle** (`OUTSTATION_ROUND_TRIP` only): Confirmation toggle calls `POST /api/trips/${tripId}/toggle-day-halt`. When `DAY_HALT` is active, GPS tracking pauses and the return swipe button is locked behind a `"Day Halt Active"` banner.
   - Driver swipes **"Start Return Trip"** → confirms modal → calls `POST /api/trips/${tripId}/return-start` → navigates to **`ReturnTripMapScreen`**.

6. **Step 6 — Return Journey *(Round-Trip Only)* ([ReturnTripMapScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ReturnTripMapScreen.tsx))**:
   - Navigates back to `return_lat/lng || pickup_lat/lng` with snapped route tracking and `50m` arrival notification.
   - Driver swipes **"Reached Destination"** (`> 0.5km` guard) → calls `POST /api/trips/${tripId}/return-reached` → navigates to **`PaymentCollectionScreen`**.

7. **Step 7 — Payment Collection, Rider Rating, Wallet Settlement & Trip End ([PaymentCollectionScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/PaymentCollectionScreen.tsx))**:
   - Shows detailed Fare Breakdown (`base_fare`, `distance_fare`, `time_fare`, `driver_allowance`, `waiting_charges`, tolls/night/extra charges, `total_fare`) and collapsible Trip Summary.
   - Driver selects Payment Mode (**`CASH`** or **`UPI`** with gallery QR option) and gives a **1–5 Star Rider Rating** (default `5`).
   - Tapping **"End Trip"** calls `POST /api/trips/${tripId}/complete` (`{ distance_km, trip_duration_minutes, user_rating, payment_mode }`), invalidating `['Driver', 'RideWallet']`. Backend deducts the ride charge from the driver's **10x Ride-Value Wallet only upon successful completion** and emits `WALLET_DEDUCTED` / `WALLET_UPDATED`.
   - Shows `"Trip Completed!"` confirmation and resets to **`DashboardScreen`** after `5s` (`clearAcceptedRide()`).

8. **Trip Cancellations & In-Trip Tools**:
   - **Driver Cancel**: Available on Pickup, OTP, Drop, Return, and Scheduled screens via `CancellationModal` (`POST /api/trips/cancel/${tripId}`). Cancelled rides do **not** deduct from the Ride Wallet.
   - **Rider / Admin Cancel**: Global socket + FCM + `30s` `getTripById` polling clears `rideSlice`, speaks alert via TTS, and resets to `DashboardScreen`.
   - **In-Trip Chat ([Chatscreen/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Chatscreen/index.tsx))**: Real-time Socket.IO messaging (`text`, 5 quick replies, images, live GPS location cards) with `sent`/`delivered`/`seen` ticks; auto-locks when trip ends or cancels.
   - **In-Trip SOS**: Triggerable from all map/waiting screens (`POST /api/sos/trigger` + `tel:112`).

---

## Section 15: Scheduled Rides Flow (`Requests` Tab)

**Screens**: [ScheduledRidesScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ScheduledRidesScreen.tsx), [ScheduledRideDetailsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Requests/ScheduledRideDetailsScreen.tsx)

1. **Discovery & Filters**:
   - Two tabs: **Accepted Ride** (`live`) and **Scheduled Rides** (`scheduled`), polling `GET /api/trips/all?booking_type=SCHEDULED` every `10s` + real-time sockets (`NEW_SCHEDULED_RIDE`, `SCHEDULED_RIDE_TAKEN`, `SCHEDULED_RIDE_CANCELLED`).
   - Filters by date strip (`All Dates`, `Today`, `+2 days`, custom `DateTimePicker`), ride type (`one_way`, `round_trip`, `outstation_one_way`, `outstation_round_trip`), and sort (`time`, `price`, `distance`).
2. **Accept Rules & Guards**:
   - Active internet required.
   - **Single Accepted Ride Lock**: Cannot accept if another ride is already accepted/active.
   - **Ride-Value Wallet Eligibility (`useRideWallet.ensureRideEligibility()`)**: Verifies `available_balance >= min_required_balance` (default `₹1`) **without deducting on accept** (deduction happens only upon ride completion). If insufficient (or backend rejects with a balance/wallet/recharge error), prompts `"Insufficient Ride Balance"` → `RechargePlanScreen`.
   - **1-Hour Overlap Guard**: Prevents accepting rides within `±1 hour` of an existing accepted ride.
3. **Reminders & Departure**:
   - Accepting schedules 4 Notifee reminders (`-60m`, `-30m` full-screen critical alarm, `-10m`, `0m`).
   - Tapping **Start Navigation** verifies `isOnline === true` and confirms trip isn't cancelled via `GET /api/trips/bytripid/${tripId}`, calls `POST /trips/${tripId}/arriving`, and opens `PickupMapScreen`.

---

# Part D: All 12 Profile Features (One by One)

## Section 16: Profile Hub & Complete Feature Specifications

**Profile Hub Screen**: [Profile/index.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/index.tsx) (Bottom Tab: **`Profile`**)

At the top of the Profile Hub, the driver sees:
- **Customizable Cover Banner**: Tap banner or edit pencil to pick from 5 preset banners (`BANNERS`), persisted in Redux `bannerIndex`.
- **Profile Photo & Zoom**: Tap avatar to inspect selfie/photo in `ImageZoomModal` (`resolveImageUrl(user.profile_picture)`).
- **Identity Header**: Full name (`user.full_name`), `+91` phone number, and `ID: <t2d_id>`.
- **3 Live Stat Cards**:
  1. **Driver Rating**: Dynamically computed via `calculateAverageRating` across `GET /api/drivers/activity/:driverId?limit=1000` (fallback `user.rating`).
  2. **Total Rides**: Completed rides count from history (fallback `user.total_trips`).
  3. **Working Period**: Years calculated from `user.created_at` (minimum `0.1`).

Below the header, the **12 Profile Features** are listed in exact menu order:

---

### Feature 1: Performance (`DriverPerformanceScreen`)
**Screen**: [DriverPerformanceScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/DriverPerformanceScreen.tsx) | **Utils**: [performanceUtils.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/performanceUtils.ts)
- **Timeframes**: Toggle between **`Week`** (last 7 days) and **`Month`** (last 30 days).
- **APIs**: `GET /api/drivers/activity/:driverId?from=...&to=...`, `GET /api/drivers/performance/:driverId?period=...`, and `POST /api/drivers/performance/:id/percentile`.
- **Metrics & Exact Weighted Score Formula (`0–100`)**:
  - **Rating** (`(rating / 5) * 100`): **`30%`** weight
  - **Acceptance Rate** (`accepted / total`): **`25%`** weight *(or `30%` if on-time timestamps unavailable)*
  - **Completion Rate** (`completed / accepted`): **`25%`** weight *(or `30%` if on-time unavailable)*
  - **On-Time Arrival Rate** (5-min grace vs `scheduled_at`/`created_at`): **`10%`** weight *(or `-1` if unavailable)*
  - **Low-Cancellation Rate** (`100 - cancellationRate`): **`10%`** weight
- **Score Labels & Gauge Colors**: `90+` Excellent (Green), `80–89` Great (Blue), `70–79` Good (Amber), `60–69` Fair (Amber), `< 60` Needs Improvement (Red).
- **Screen Functions**:
  - Renders `SemiCircleGauge` SVG score dial and expandable metric breakdown.
  - Syncs score to `POST /api/drivers/performance/:id/percentile` and displays **city percentile rank** (`Top (100 - percentile)% drivers in your city`).
  - Generates up to **3 prioritized dynamic improvement tips** (`getDynamicTips()`).

---

### Feature 2: Profile Info / Personal Details (`ProfileDetailsScreen`)
**Screen**: [ProfileDetailsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileDetailsScreen.tsx) | **Utils**: [profileUtils.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/profileUtils.ts)
- **APIs**: `GET /api/drivers/today-overview/:driverId` and `GET /api/drivers/performance/:driverId?period=today`.
- **Completion Score Breakdown (`calculateCompletion`, `0–100%`)**:
  - **Personal Info (`30%`)**: Name (`10%`), Phone (`10%`), Profile Selfie (`10%`).
  - **Essential Documents (`40%`)**: Driving License (`10%`), Aadhaar (`10%`), PAN (`10%`), Police Verification (`10%`).
  - **Address Details (`15%`)**: Street / City / Pincode present.
  - **Additional & Emergency (`15%`)**: Email (`5%`), Trusted Contact (`5%`), Alternate Contact (`5%`).
- **Screen Functions**:
  - `"Complete Now"` CTA routes directly to `ProfileDocumentsScreen` or `SosContactsScreen` based on the first missing item.
  - Edit button triggers support call (`tel:+919043522612`) for verified-identity changes.
  - Displays personal details (with `Verified` badges), horizontal document cards with expiry/status icons, and links to Trusted Contacts, Settings, and Help Center.

---

### Feature 3: Trusted Contacts / SOS (`SosContactsScreen`)
**Screen**: [SosContactsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SosContactsScreen.tsx)
- **APIs**: `GET /sos/contacts`, `POST /sos/contacts` (`{ name, phone, relationship }`), `DELETE /sos/contacts/:id`.
- **Features & Rules**:
  - Enforces a maximum of **5 trusted contacts**.
  - **Add Contact**: Manual entry OR **Import from Phonebook** (`react-native-select-contact`, requests `READ_CONTACTS` permission on Android).
  - **Relationship Chips**: `Family`, `Friend`, `Spouse`, `Work`, `Other`.
  - Delete confirmation modal before removing any contact.

---

### Feature 4: Recharge Ride Wallet (`RechargePlanScreen` & `RechargeSuccessScreen`)
**Screens**: [SubscriptionPlanScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/SubscriptionPlanScreen.tsx) (Route: `RechargePlanScreen`), [RechargeSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RechargeSuccessScreen.tsx), [PaymentFailedScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/PaymentFailedScreen.tsx)
- **APIs**: `GET /api/recharge-plans`, `GET /api/wallet/summary`, `GET /api/promos/available`, `POST /api/promos/validate`, `POST /api/wallet/recharge/create-order`, `POST /api/wallet/recharge/verify`, `GET /api/wallet/recharge/status/:orderId`.
- **Screen Functions & Rules**:
  - **Current Balance Header**: Shows `Available Ride Balance` (`Never Expires`, `Deducted after ride`, `10x VALUE` badge) and header pill linking to `RideWalletScreen`.
  - **Recharge Amount Cards**: Lists backend-active recharge plans (`You Pay ₹X` → `Wallet Receives ₹10X`, auto-selecting `₹100` or the first active plan).
  - **Promo / Referral Bonus Card**: Applies promo or referral reward codes (`POST /api/promos/validate`) for extra Ride Value on top of the 10x credit.
  - **Policy Transparency Box**: Explicitly states no auto-renewal, no expiry, post-ride-only deduction, and non-refundable separation from cash earnings.
  - **Checkout & Recovery**: Sticky bottom CTA opens `RazorpayCheckout` with an idempotency key (`rch_*`) and concurrent-submit lock (`isSubmittingRef`). Network/5xx/`PENDING` outcomes open the **Verification Pending** recovery modal (`Check Status & Verify`) to prevent double payment; confirmed payments reset to `RechargeSuccessScreen` with `RNPrint` PDF receipt download.

---

### Feature 5: Ride Wallet (10x) (`RideWalletScreen`)
**Screen**: [RideWalletScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RideWalletScreen.tsx) | **Hook & Utils**: [useRideWallet.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useRideWallet.ts), [walletUtils.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/utils/walletUtils.ts)
- **APIs**: `GET /api/wallet/summary`, `GET /api/wallet/transactions?limit=100&offset=0`.
- **Features**:
  - **Green Summary Card**: Displays `Available Ride Balance`, `Never Expires` & `Non-refundable` badges, `"Recharge 10x"` button (`RechargePlanScreen`), `Total Value Credited`, and `Total Ride Consumed`.
  - **Low Balance Alert Banner**: Appears when `available_balance <= low_balance_threshold` (default `₹100`; special empty message at `₹0`) and taps through to `RechargePlanScreen`.
  - **Ledger Filter Chips**: `All` (`ALL`), `Recharges` (`RECHARGE`), `Ride Deductions` (`COMPLETED_RIDE`), `Adjustments` (`ADMIN_ADJUSTMENT`).
  - **Ledger Entry Detail Modal**: Tapping any transaction opens a bottom sheet showing `Reference ID` (tap to copy), `Source / Type`, `Status`, `Actual Payment Paid`, `Payment Ref`, `Ride ID`, `Balance Before`, `Balance After`, and timestamp.

---

### Feature 6: My Wallet (`WalletScreen` — Legacy Cash / Top-Up Wallet)
**Screens**: [WalletScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/WalletScreen.tsx), [AddMoneyScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/AddMoneyScreen.tsx), [WalletPinSetupScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/WalletPinSetupScreen.tsx), [TransactionHistoryScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/TransactionHistoryScreen.tsx), [TransactionDetailScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/TransactionDetailScreen.tsx), [WalletSuccessScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/WalletSuccessScreen.tsx)
- **Wallet Hub (`WalletScreen`)**:
  - Fetches `GET /api/drivers/wallet/:driverId/balance` and `/transactions`, computing running `closingBalance` backwards from current balance.
  - Quick Actions: **Add Money** (`AddMoneyScreen`), **Recharge Plan** (`RechargePlanScreen`), **Transaction History** (`TransactionHistoryScreen`), and **Set / Update PIN** (`WalletPinSetupScreen`, label adapts to `user.has_wallet_pin`).
  - Displays top 3 recent transactions (`WALLET_TOPUP`, `REFERRAL_BONUS`, `REFUND`, `PENALTY`, `INCENTIVE`).
- **Add Money (`AddMoneyScreen`)**:
  - Presets (`₹100`, `₹200`, `₹500`, `₹1000`, `₹2000`) or custom amount (enforces **`min ₹100`**).
  - Calls `POST /api/drivers/wallet/:driverId/topup/order` → opens `RazorpayCheckout.open` → verifies via `POST /api/drivers/wallet/:driverId/topup/verify` → routes to **`WalletSuccessScreen`** (hardware back redirects to `WalletScreen`; supports `RNPrint` receipt) or **`PaymentFailedScreen`**.
- **Wallet PIN Setup (`WalletPinSetupScreen`)**:
  - Custom numeric keypad: Step 1 enter 4-digit PIN → Step 2 confirm 4-digit PIN (mismatch resets to Step 1 with toast).
  - Submits `POST /api/drivers/wallet/:id/setup-pin` (`{ pin }`), sets `user.has_wallet_pin = true`, and returns.
- **Transaction History & Detail**:
  - `TransactionHistoryScreen`: Custom Start/End `DateTimePicker` filter + full ledger with closing balance per row.
  - `TransactionDetailScreen`: Shows payment method, previous/new balance, `₹0.00` convenience fee, copyable Transaction/Order/Payment IDs, `"Need Help?"` → `HelpCenterScreen`, and `"Download Receipt"` via `RNPrint.print()`.

---

### Feature 7: Earnings (`EarningsScreen` & `EarningsTransactionsScreen`)
**Screens**: [EarningsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/EarningsScreen.tsx), [EarningsTransactionsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/EarningsTransactionsScreen.tsx)
- **APIs**: `GET /api/drivers/earnings/:driverId/summary`, `GET /api/drivers/earnings/:driverId/transactions`, `GET /api/drivers/wallet/:driverId/balance`.
- **Earnings Overview (`EarningsScreen`)**:
  - **Timeframe Filters**: `Lifetime`, `Month` (1st of month → now), `Week` (Monday → now), `Today` (start of day → now).
  - **Hero Card & 4-Stat Grid**: Total Earnings, Growth % vs previous period (hidden on `lifetime`), Available Wallet Balance, Total Rides, Online Hours (`Xh Ym`), Average Earnings per trip.
  - **Charts (`react-native-gifted-charts`)**: `LineChart` earnings trend (with long-press interactive pointer tooltip) and `PieChart` donut breakdown (**Base Fare**, **Extra Timing**, **Incentives**, **Tips**).
  - **Recent Transactions (Top 5)**: Tapping routes by `tx.source` (`'ride'` → `RideDetailScreen`; `'wallet'` → `TransactionDetailScreen`).
- **Full Statement (`EarningsTransactionsScreen`)**:
  - Filters: `All`, `Today`, `Week`, `Month`, and `Other` (custom Start/End `DateTimePicker` modal).
  - Displays Lifetime Credits, Filter Debits, Filter Credits, and date-grouped transactions.

---

### Feature 8: Refer & Earn (`ReferEarnScreen`)
**Screen**: [ReferEarnScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ReferEarnScreen.tsx)
- **APIs**: `GET /api/drivers/referral/code` and `GET /api/drivers/referral/stats`.
- **Features**:
  - Displays unique `referral_code` with 1-tap Clipboard copy and share buttons (WhatsApp & native `Share.share` using backend `share_message`).
  - Live stats cards: `total_referrals`, `successful_referrals`, `pending_referrals`, and `total_earned_coupons`.
  - Lists `earned_coupons[]` with copyable coupon codes for **ride wallet reward bonuses** (applicable on `RechargePlanScreen`) + `"How It Works"` guide.

---

### Feature 9: Activity / Ride History (`RideActivityScreen` & `RideDetailScreen`)
**Screens**: [RideActivityScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RideActivityScreen.tsx), [RideDetailScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/RideDetailScreen.tsx)
- **Activity List (`RideActivityScreen`)**:
  - **Date Filters**: `All`, `Today`, `Week`, `Month`, and `Other` (Quick Ranges: Today, Yesterday, Last 7 Days, or custom `YYYY-MM-DD` date pickers).
  - **Status Tabs**: `All`, `Completed`, `Cancelled`.
  - Computes dynamic overview stats (`tripsCompleted`, `cancelledTrips`, `tripDurationHours`, `totalEarnings`, `avgRating`), displays top 3 rides with `"View All"` / `"Show Less"` toggle.
- **Ride Detail (`RideDetailScreen`)**:
  - Refetches `GET /api/trips/bytripid/:tripId`.
  - Shows status & earnings card, `MapView` (`PROVIDER_GOOGLE`) with pickup/drop markers & dashed `Polyline`, `trip_changes` timeline (including round-trip return leg), distance (`calculateDistance`), duration, package hours, ride type, payment method, and fare breakdown.
  - **Actions**: **`RNPrint.print()` HTML Invoice**, **`Share.share()` Summary**, **Call / SMS Rider**, and **"Report Issue"** modal (`Payment Issue`, `Passenger Behavior`, `Wrong Route`, `App Glitch`, `Other` → `POST /api/support/tickets`).

---

### Feature 10: Documents (`ProfileDocumentsScreen`)
**Screen**: [ProfileDocumentsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileDocumentsScreen.tsx)
- **API**: `GET /api/drivers/documents/driver/:driverId` (syncs to Redux `documents_data`).
- **Features**:
  - Shows all 5 onboarding documents (`Profile_Selfie`, `Driving_License`, `Pan_Card`, `Aadhar_Card`, `Police_Verification` optional) with circular completion progress and per-doc status badges (`verified`/`approved`, `pending`/`uploaded`, `rejected` with `rejection_reason`, `missing`).
  - Tap **Approved / Uploaded** doc → full-screen `ImageZoomModal`.
  - Tap **Missing / Rejected** doc → opens `DocumentUploadScreen` for immediate capture & upload.
  - Bulb icon opens Document Approval Tips modal.

---

### Feature 11: Settings (`ProfileSettingsScreen`)
**Screen**: [ProfileSettingsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/ProfileSettingsScreen.tsx)
- **Driver Preferences**:
  - **Vibration Alerts Switch**: Updates Redux `isVibrationEnabled` and syncs to backend via `PATCH /api/drivers/:id` (`{ is_vibration_enabled }`).
- **App Preferences**:
  - **Dark Mode Switch**: Switches `ThemeContext` (`dark` / `light`, persisted in `AsyncStorage` `'themeMode'`).
  - **Language Selector**: Cycles `en` (English) → `ta` (தமிழ்) → `hi` (हिन्दी), updating `Redux`, `i18next`, `moment.locale`, and backend (`PATCH /api/drivers/:id` `{ language }`).
- **Navigation Links**: `HelpCenterScreen`, `EmergencySupportScreen`, `LegalAgreementsScreen`, `AboutAppScreen`.
- **Logout**: `ConfirmationModal` → calls `POST /api/auth/signout/:id` + `logoutUser(dispatch)` (clears Keychain, AsyncStorage, RTK caches, and Redux) → resets to `AuthNavigation`.

---

### Feature 12: Help & Support (`HelpCenterScreen` & Support Suite)
**Screens**: `src/Screens/Profile/Support/**`
1. **Help Center ([HelpCenterScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/HelpCenterScreen.tsx))**: Search bar (forwards query to `ChatbotScreen`), expandable Popular Topics (including **`Recharge & Ride Wallet`**, routing to `FAQScreen` by category), `"Call Us"` (`tel:18001234567`), and `"Chat Now"` (`ChatbotScreen`).
2. **FAQs ([FAQScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/FAQScreen.tsx))**: Searchable FAQs across 5 categories (`Payments`, `Trips`, `Account`, `Recharge` ["Ride Wallet"], `General`) with expandable accordions covering 10x Ride Wallet rules (no expiry, no auto-renewal, post-ride-only deduction, non-refundable policy).
3. **AI Chatbot ([ChatbotScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/ChatbotScreen.tsx))**: 6 topic chips, 4 quick actions, typing animation, calls `POST /api/support/chatbot/message` (last 20 messages); header history icon → `ChatHistoryScreen`.
4. **Support Tickets ([ChatHistoryScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/ChatHistoryScreen.tsx), [TicketChatScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/TicketChatScreen.tsx))**: Fetches `GET /api/support/tickets/driver/:driverId`, groups tickets (`Today`, `Yesterday`, `This Week`, `Older`) with time/search filters; `TicketChatScreen` polls `GET /api/support/tickets/:ticketId/messages` every `5s`.
5. **Emergency Support ([EmergencySupportScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/EmergencySupportScreen.tsx))**: Main SOS trigger (`POST /api/sos/trigger` + `tel:112`), quick-dial cards (`112` Police, `108` Ambulance, `103` Traffic, `1800123456` Helpline), and Share Live GPS Google Maps link.
6. **Contact, About & Legal**: [ContactSupportScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/ContactSupportScreen.tsx) (Phone `+919043522612`, Email `support@vdrive.com`, WhatsApp), [AboutAppScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/AboutAppScreen.tsx) (`VDrive`, v`1.0.4`), and [LegalAgreementsScreen.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Screens/Profile/Support/LegalAgreementsScreen.tsx) (`Privacy` & `Terms` tabs).

---

# Part E: Background Services, Push Notifications, Overlay & Session Security

## Section 17: Real-Time Infrastructure & Background Reliability

1. **Token Auto-Refresh & Multi-Device Logout ([baseQueryWithReauth.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/baseQueryWithReauth.ts))**:
   - Uses a single-flight mutex on `401 TOKEN_EXPIRED` (`POST /api/auth/refresh-token`, up to 3 retries with exponential backoff).
   - `FORCE_LOGOUT` / `SESSION_EXPIRED` alerts `"Your account was logged in from another device."` and triggers `logoutUser(dispatch)` (clearing Keychain, AsyncStorage, RTK caches, and Redux).
2. **Global Socket Connection & Real-Time Sync ([SocketProvider.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/src/Socket/SocketProvider.tsx), [App.tsx](file:///Users/karthikeyan/t2drive/driver-app-native/App.tsx))**:
   - Connects `socketService` as soon as `driverId && accessToken` are present (so Video KYC, document status, account blocks, scheduled rides, and wallet updates arrive even when offline).
   - Listens to `WALLET_UPDATED`, `WALLET_CREDITED`, and `WALLET_DEDUCTED` to invalidate `['RideWallet', 'Driver']` and sync `userSlice.user.wallet_balance` / `ride_wallet` immediately.
3. **Background Location Handoff ([useLocationTracker.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/hooks/useLocationTracker.ts), [backgroundLocationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/backgroundLocationService.ts))**:
   - **Foreground (`active`)**: `Geolocation.watchPosition` (`moving`: `10m`/`20s`; `idle`: `20m`/`30s`).
   - **Background (`background`/`inactive`)**: Android foreground service (`vDriveLocationTracking`, started while foregrounded for Android 14+ compliance) takes over `driver_location_update` + `updateDriverLocation` emissions with persistent notification (`'🚀 Ready to Earn!'` or `'🚗 Trip in Progress'`).
4. **Android Floating Quick-Access Overlay ([floatingOverlayService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/service/floatingOverlayService.ts))**:
   - Draggable `56dp` circular bubble (`SYSTEM_ALERT_WINDOW`) synced in `RootNavigation`: `'INCOMING_RIDE'`, `'ACTIVE_TRIP'`, `'ROUND_TRIP_WAITING'`, `'DEFAULT'`, or stopped offline. Tapping brings `MainActivity` to front and restores the active trip screen.
5. **Push Notifications & Full-Screen Alerts ([notificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/notificationService.ts), [CustomNotificationService.ts](file:///Users/karthikeyan/t2drive/driver-app-native/src/services/CustomNotificationService.ts))**:
   - Foreground suppresses duplicate system notifications for active ride alerts, chat messages, and support replies (handled via Socket.IO), and routes `VIDEO_KYC_INCOMING_CALL` directly to `VideoKycIncomingCallBanner`.
   - Background/quit `NEW_RIDE_REQUEST` on Android renders `CustomNotificationModule` (`RemoteViews` with fare, distance, `VIEW RIDE` button, and `setFullScreenIntent`); `VIDEO_KYC_INCOMING_CALL` displays an ongoing full-screen call notification (`video_kyc_calls_v2`, `bypassDnd: true`, `Accept` / headless `Decline`).
   - Notification taps route by type: `LOW_WALLET_BALANCE` → `RechargePlanScreen`, `WALLET_TRANSACTION` → `RideWalletScreen`, `SCHEDULED_REMINDER` → `ScheduledRides`, `CHAT_MESSAGE` → `ChatScreen`.
   - Notifee channels: `ride_requests`, `general`, `video_kyc_calls_v2`, `scheduled_rides_v2`, `scheduled_alerts_v2`, `scheduled_alerts_loud_v2`, `trip_alerts`, `default`.
