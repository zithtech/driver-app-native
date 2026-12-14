jest.mock('react-native-keychain', () => ({
  setGenericPassword: jest.fn(),
  getGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
}));

const mockStorageMap = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(async (k: string, v: string) => {
    mockStorageMap.set(k, v);
  }),
  getItem: jest.fn(async (k: string) => mockStorageMap.get(k) ?? null),
  removeItem: jest.fn(async (k: string) => {
    mockStorageMap.delete(k);
  }),
  clear: jest.fn(async () => {
    mockStorageMap.clear();
  }),
}));

import {
  areRequiredDocumentsVerified,
  getOnboardingGate,
  getOnboardingStageRoute,
  getRestoredRoutes,
  isKycVerifiedUser,
  isOnboardingCompleted,
  LAST_ROUTE_STORAGE_KEY,
  resolveProfileOnboardingState,
  saveLastRoute,
  updateOnboardingGate,
} from '../src/utils/onboardingNavigation';
import {
  AddressDetails_Nav,
  Blocked_Nav,
  Dashboard_Nav,
  DeviceCompatibilityCheck_Nav,
  DocumentScreen_Nav,
  DocumentUploadScreen_Nav,
  DrivingTestCompletion_Nav,
  DrivingTestIntro_Nav,
  DrivingTestResult_Nav,
  LiveDrivingTest_Nav,
  Onboarding_Nav,
  OnboardingFinalStatus_Nav,
  PersonalDetails_Nav,
  VerificationSuccessScreen_Nav,
  VideoKYCCall_Nav,
  VideoKYCWaiting_Nav,
} from '../src/Navigations/navigations';
import { storage } from '../src/service/utils/storage';

describe('onboardingNavigation', () => {
  beforeEach(() => {
    mockStorageMap.clear();
  });

  it('enforces sequential onboarding gates without skipping document upload or Video KYC', () => {
    const baseUser = { accessToken: 'tok', driverId: 'drv-1' };

    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'PHONE_VERIFIED' })).toBe(PersonalDetails_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'PROFILE_COMPLETED' })).toBe(AddressDetails_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'ADDRESS_COMPLETED' })).toBe(Onboarding_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DOCS_UPLOADING' })).toBe(DocumentScreen_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DOCS_REJECTED' })).toBe(DocumentScreen_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DOCS_SUBMITTED' })).toBe(DocumentScreen_Nav);

    // Documents verified unlocks Video KYC screen (VerificationSuccessScreen), NOT Dashboard
    expect(isOnboardingCompleted({ ...baseUser, onboarding_status: 'DOCUMENTS_APPROVED' })).toBe(false);
    expect(isOnboardingCompleted({ ...baseUser, onboarding_status: 'DOCUMENTS_VERIFIED' })).toBe(false);
    expect(isKycVerifiedUser({ ...baseUser, onboarding_status: 'DOCUMENTS_VERIFIED' })).toBe(false);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DOCUMENTS_APPROVED' })).toBe(VerificationSuccessScreen_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DOCUMENTS_VERIFIED' })).toBe(VerificationSuccessScreen_Nav);

    // All Video KYC waiting sub-statuses recover to VideoKYCWaitingScreen
    for (const s of [
      'VIDEO_KYC_WAITING',
      'VIDEO_KYC_REQUESTED',
      'VIDEO_KYC_RETRYING',
      'VIDEO_KYC_PENDING_SCHEDULING',
      'VIDEO_KYC_SCHEDULED',
    ]) {
      expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: s })).toBe(VideoKYCWaiting_Nav);
    }

    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'VIDEO_KYC_IN_PROGRESS' })).toBe(VideoKYCCall_Nav);

    // Video KYC verified unlocks Driving Test
    expect(isKycVerifiedUser({ ...baseUser, onboarding_status: 'KYC_VERIFIED' })).toBe(true);
    expect(isOnboardingCompleted({ ...baseUser, onboarding_status: 'KYC_VERIFIED' })).toBe(false);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'KYC_VERIFIED' })).toBe(DrivingTestIntro_Nav);

    // Driving test in progress & completion recovery
    expect(
      getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DRIVING_TEST_IN_PROGRESS' })
    ).toBe(LiveDrivingTest_Nav);
    expect(
      getOnboardingStageRoute(
        { ...baseUser, onboarding_status: 'DRIVING_TEST_IN_PROGRESS' },
        { hasPendingDrivingTestCompletion: true }
      )
    ).toBe(DrivingTestCompletion_Nav);

    // Post-test approval states
    expect(
      getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DRIVING_TEST_PENDING_APPROVAL' })
    ).toBe(OnboardingFinalStatus_Nav);
    expect(
      getOnboardingStageRoute({ ...baseUser, onboarding_status: 'DRIVING_TEST_RETEST_REQUIRED' })
    ).toBe(OnboardingFinalStatus_Nav);

    // Active states unlock Dashboard
    expect(isOnboardingCompleted({ ...baseUser, onboarding_status: 'ACTIVE' })).toBe(true);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'ACTIVE' })).toBe(Dashboard_Nav);
    expect(getOnboardingStageRoute({ ...baseUser, onboarding_status: 'ACTIVE', status: 'blocked' })).toBe(Blocked_Nav);
  });

  it('persists and restores last valid sub-screen within the same stage and ignores stale screen when backend stage advances', async () => {
    const userPreDocs = { accessToken: 'tok', driverId: 'drv-1', onboarding_status: 'ADDRESS_COMPLETED' };
    await saveLastRoute(userPreDocs, {
      index: 1,
      routes: [{ name: Onboarding_Nav }, { name: DocumentScreen_Nav }],
    });
    let saved = await storage.get(LAST_ROUTE_STORAGE_KEY);
    expect(getRestoredRoutes(userPreDocs, saved)).toEqual([
      { name: Onboarding_Nav },
      { name: DocumentScreen_Nav, params: undefined },
    ]);

    // While user was on DocumentUploadScreen and closed app
    const userUploading = { accessToken: 'tok', driverId: 'drv-1', onboarding_status: 'DOCS_UPLOADING' };
    const docParam = { key: 'Pan_Card', backendType: 'pan_card', labelKey: 'pan_card', side: ['front'] };
    await saveLastRoute(userUploading, {
      index: 1,
      routes: [
        { name: DocumentScreen_Nav },
        { name: DocumentUploadScreen_Nav, params: { doc: docParam } },
      ],
    });
    saved = await storage.get(LAST_ROUTE_STORAGE_KEY);
    expect(getRestoredRoutes(userUploading, saved)).toEqual([
      { name: DocumentScreen_Nav },
      { name: DocumentUploadScreen_Nav, params: { doc: docParam } },
    ]);

    // If admin approves docs while app was closed, stage changed -> must ignore old saved screen and go to VerificationSuccessScreen
    const userDocsApproved = { accessToken: 'tok', driverId: 'drv-1', onboarding_status: 'DOCUMENTS_APPROVED' };
    expect(getRestoredRoutes(userDocsApproved, saved)).toEqual([
      { name: VerificationSuccessScreen_Nav },
    ]);

    // Driving test device compatibility check sub-screen restoration
    const userKycVerified = { accessToken: 'tok', driverId: 'drv-1', onboarding_status: 'KYC_VERIFIED' };
    await saveLastRoute(userKycVerified, {
      index: 1,
      routes: [{ name: DrivingTestIntro_Nav }, { name: DeviceCompatibilityCheck_Nav }],
    });
    saved = await storage.get(LAST_ROUTE_STORAGE_KEY);
    expect(getRestoredRoutes(userKycVerified, saved)).toEqual([
      { name: DrivingTestIntro_Nav },
      { name: DeviceCompatibilityCheck_Nav, params: undefined },
    ]);

    // Driving test result screen restoration
    const userPostTest = { accessToken: 'tok', driverId: 'drv-1', onboarding_status: 'DRIVING_TEST_PENDING_APPROVAL' };
    await saveLastRoute(userPostTest, {
      index: 0,
      routes: [{ name: DrivingTestResult_Nav, params: { score: 92 } }],
    });
    saved = await storage.get(LAST_ROUTE_STORAGE_KEY);
    expect(getRestoredRoutes(userPostTest, saved)).toEqual([
      { name: OnboardingFinalStatus_Nav },
      { name: DrivingTestResult_Nav, params: { score: 92 } },
    ]);

    // Active driver on RechargePlanScreen restores back to Dashboard -> RechargePlanScreen
    const userActive = { accessToken: 'tok', driverId: 'drv-1', onboarding_status: 'ACTIVE' };
    await saveLastRoute(userActive, {
      index: 1,
      routes: [{ name: Dashboard_Nav }, { name: 'RechargePlanScreen' }],
    });
    saved = await storage.get(LAST_ROUTE_STORAGE_KEY);
    expect(getRestoredRoutes(userActive, saved)).toEqual([
      { name: Dashboard_Nav },
      { name: 'RechargePlanScreen', params: undefined },
    ]);
  });

  it('correctly verifies required document completeness', () => {
    const incompleteDocs = [
      { document_type: 'driving_license', status: 'approved' },
      { document_type: 'pan_card', status: 'approved' },
      { document_type: 'profile_selfie', status: 'approved' },
      // aadhaar_card missing
    ];
    expect(areRequiredDocumentsVerified(incompleteDocs)).toBe(false);

    const completeDocs = [
      { document_type: 'driving_license', status: 'approved' },
      { document_type: 'pan_card', status: 'verified' },
      { document_type: 'profile_selfie', status: 'approved' },
      { document_type: 'aadhaar_card', status: 'verified' },
    ];
    expect(areRequiredDocumentsVerified(completeDocs)).toBe(true);

    const completeRecord = {
      driving_license: { status: 'approved' },
      pan_card: { status: 'approved' },
      profile_selfie: { status: 'approved' },
      aadhar_card: { status: 'approved' },
    };
    expect(areRequiredDocumentsVerified(completeRecord)).toBe(true);
  });

  it('prevents premature Dashboard navigation when backend returns active flags during intermediate stages', () => {
    // Backend sets status='active' and onboarding_completed=true immediately after docs approved
    const prematureActiveUser = {
      driverId: 'drv-1',
      status: 'active',
      onboarding_completed: true,
      onboarding_status: 'DOCUMENTS_APPROVED',
    };
    expect(isOnboardingCompleted(prematureActiveUser)).toBe(false);

    const prematureVerifiedUser = {
      driverId: 'drv-1',
      status: 'active',
      onboarding_completed: true,
      onboarding_status: 'DOCUMENTS_VERIFIED',
    };
    expect(isOnboardingCompleted(prematureVerifiedUser)).toBe(false);

    const kycWaitingUser = {
      driverId: 'drv-1',
      status: 'active',
      onboarding_completed: true,
      onboarding_status: 'VIDEO_KYC_WAITING',
    };
    expect(isOnboardingCompleted(kycWaitingUser)).toBe(false);

    // Truly completed user with no intermediate status
    const trulyCompletedUser = {
      driverId: 'drv-1',
      status: 'active',
      onboarding_status: 'ACTIVE',
      onboarding_completed: true,
    };
    expect(isOnboardingCompleted(trulyCompletedUser)).toBe(true);
  });

  it('resolveProfileOnboardingState resolves stage status authoritatively', () => {
    // 1. Raw profile claims status='active' but all required docs are verified and video KYC is pending
    const rawProfile = {
      driverId: 'drv-1',
      status: 'active',
      onboarding_status: 'DOCS_SUBMITTED',
      documents: [
        { document_type: 'driving_license', status: 'approved' },
        { document_type: 'pan_card', status: 'approved' },
        { document_type: 'profile_selfie', status: 'approved' },
        { document_type: 'aadhaar_card', status: 'approved' },
      ],
    };

    const resolved = resolveProfileOnboardingState(rawProfile, {
      allRequiredDocsVerified: true,
      onboardingStatusData: {
        stages: {
          videoKyc: { status: 'PENDING' },
          drivingTest: { status: 'PENDING' },
          finalApproval: { status: 'PENDING' },
        },
      },
    });

    expect(resolved.onboarding_status).toBe('DOCUMENTS_VERIFIED');
    expect(resolved.onboarding_completed).toBe(false);

    // 2. Video KYC is completed, driving test is pending
    const resolvedKycDone = resolveProfileOnboardingState(
      { ...rawProfile, onboarding_status: 'ACTIVE' },
      {
        allRequiredDocsVerified: true,
        onboardingStatusData: {
          stages: {
            videoKyc: { status: 'APPROVED' },
            drivingTest: { status: 'PENDING' },
            finalApproval: { status: 'PENDING' },
          },
        },
      }
    );
    expect(resolvedKycDone.onboarding_status).toBe('KYC_VERIFIED');
    expect(resolvedKycDone.onboarding_completed).toBe(false);

    // 3. All stages completed & approved
    const resolvedAllDone = resolveProfileOnboardingState(
      { ...rawProfile, onboarding_status: 'ACTIVE' },
      {
        allRequiredDocsVerified: true,
        onboardingStatusData: {
          stages: {
            videoKyc: { status: 'APPROVED' },
            drivingTest: { status: 'PASSED', score: 95 },
            finalApproval: { status: 'APPROVED' },
          },
        },
      }
    );
    expect(resolvedAllDone.onboarding_status).toBe('ACTIVE');
    expect(resolvedAllDone.onboarding_completed).toBe(true);

    // 4. Veteran driver with prior trips is never re-gated
    const veteranDriver = {
      driverId: 'drv-veteran',
      status: 'active',
      total_trips: 42,
      onboarding_status: 'ACTIVE',
      onboarding_completed: true,
    };
    const resolvedVeteran = resolveProfileOnboardingState(veteranDriver);
    expect(resolvedVeteran.onboarding_status).toBe('ACTIVE');
    expect(resolvedVeteran.onboarding_completed).toBe(true);
  });

  it('persists and retrieves onboarding gate state', async () => {
    await updateOnboardingGate('drv-gate-1', { kycVerified: true });
    let gate = await getOnboardingGate('drv-gate-1');
    expect(gate).not.toBeNull();
    expect(gate?.kycVerified).toBe(true);
    expect(gate?.drivingTestCompleted).toBeUndefined();

    await updateOnboardingGate('drv-gate-1', { drivingTestCompleted: true });
    gate = await getOnboardingGate('drv-gate-1');
    expect(gate?.kycVerified).toBe(true);
    expect(gate?.drivingTestCompleted).toBe(true);
  });
});
