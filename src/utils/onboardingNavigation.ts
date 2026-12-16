import { storage } from '../service/utils/storage';
import {
  AddressDetails_Nav,
  Auth_Nav,
  Blocked_Nav,
  Dashboard_Nav,
  DeviceCompatibilityCheck_Nav,
  NearbyGroundSelection_Nav,
  MountCalibration_Nav,
  DocumentScreen_Nav,
  DocumentUploadScreen_Nav,
  DrivingTestCompletion_Nav,
  DrivingTestIntro_Nav,
  DrivingTestResult_Nav,
  LiveDrivingTest_Nav,
  Onboarding_Nav,
  OnboardingFinalStatus_Nav,
  OnboardingSos_Nav,
  OTPScreen_Nav,
  PersonalDetails_Nav,
  SmartSelfieScreen_Nav,
  VerificationSuccessScreen_Nav,
  VideoKYCCall_Nav,
  VideoKYCWaiting_Nav,
  WelcomeScreen_Nav,
} from '../Navigations/navigations';

export const LAST_ROUTE_STORAGE_KEY = 'LAST_APP_ROUTE_V1';
export const PENDING_DRIVING_TEST_COMPLETION_KEY = 'PENDING_DRIVING_TEST_COMPLETION';
export const ONBOARDING_GATE_STORAGE_KEY = 'ONBOARDING_STAGE_GATE_V1';

export interface OnboardingGateState {
  driverId: string;
  inOnboarding?: boolean;
  docsVerified?: boolean;
  kycVerified?: boolean;
  drivingTestCompleted?: boolean;
  finalApproved?: boolean;
  updatedAt: number;
}

export const ONBOARDING_ACTIVE_STATUSES = [
  'ONBOARDING_COMPLETED',
  'ACTIVE',
];

export const INTERMEDIATE_ONBOARDING_STATUSES = [
  'PHONE_VERIFIED',
  'PROFILE_COMPLETED',
  'ADDRESS_COMPLETED',
  'DOCS_UPLOADING',
  'DOCS_REJECTED',
  'DOCS_SUBMITTED',
  'DOCUMENTS_APPROVED',
  'DOCUMENTS_VERIFIED',
  'VIDEO_KYC_WAITING',
  'VIDEO_KYC_REQUESTED',
  'VIDEO_KYC_RETRYING',
  'VIDEO_KYC_PENDING_SCHEDULING',
  'VIDEO_KYC_SCHEDULED',
  'VIDEO_KYC_IN_PROGRESS',
  'KYC_VERIFIED',
  'DRIVING_TEST_INTRO',
  'DRIVING_TEST_ELIGIBLE',
  'DRIVING_TEST_IN_PROGRESS',
  'DRIVING_TEST_SUBMITTED',
  'DRIVING_TEST_PENDING_APPROVAL',
  'DRIVING_TEST_RETEST_REQUIRED',
];

export interface SavedRouteState {
  name: string;
  params?: Record<string, any>;
  tabName?: string;
  stageKey: string;
  driverId: string;
  savedAt: number;
}

export interface RestoredRouteItem {
  name: string;
  params?: Record<string, any>;
}

const NON_RESTORABLE_SCREENS = new Set<string>([
  Auth_Nav,
  WelcomeScreen_Nav,
  OTPScreen_Nav,
  SmartSelfieScreen_Nav,
  Blocked_Nav,
  'NavigationScreen',
  'PaymentFailedScreen',
  'WalletSuccessScreen',
  'RechargeSuccessScreen',
  // Trip screens are exclusively managed by Trip Recovery
  'PickupMapScreen',
  'PickupOTPScreen',
  'VehicleVerificationScreen',
  'DropMapScreen',
  'WaitingScreen',
  'ReturnTripMapScreen',
  'PaymentCollectionScreen',
]);

const DRIVER_TAB_NAMES = new Set(['Home', 'Requests', 'Earnings', 'Profile']);

const REQUIRED_DOC_TYPES = [
  'profile_selfie',
  'driving_license',
  'pan_card',
  'aadhaar_card',
];

export const areRequiredDocumentsVerified = (docsInput: any): boolean => {
  if (!docsInput) return false;
  const statusMap: Record<string, string> = {};

  if (Array.isArray(docsInput)) {
    docsInput.forEach((doc: any) => {
      const t = (doc?.document_type || doc?.documentType || '').toLowerCase();
      const s = (doc?.status || doc?.license_status || doc?.licenseStatus || '').toLowerCase();
      if (t) statusMap[t] = s;
    });
  } else if (typeof docsInput === 'object') {
    Object.entries(docsInput).forEach(([key, val]: [string, any]) => {
      const normalizedKey = key.toLowerCase().replace('aadhar_card', 'aadhaar_card');
      const s = (val?.status || '').toLowerCase();
      statusMap[normalizedKey] = s;
    });
  }

  return REQUIRED_DOC_TYPES.every(
    (type) => statusMap[type] === 'verified' || statusMap[type] === 'approved'
  );
};

export const hasAnyUploadedDocument = (user: any): boolean => {
  if (!user) return false;
  if (Array.isArray(user.documents_data) && user.documents_data.length > 0) {
    return true;
  }
  if (Array.isArray(user.documents) && user.documents.length > 0) {
    return true;
  }
  if (user.documents && typeof user.documents === 'object') {
    return Object.keys(user.documents).length > 0;
  }
  return false;
};

export const isKycVerifiedUser = (user: any): boolean => {
  const status = (user?.onboarding_status || '').toUpperCase();
  return (
    status === 'KYC_VERIFIED' ||
    status === 'DRIVING_TEST_INTRO' ||
    status === 'DRIVING_TEST_ELIGIBLE' ||
    status === 'DRIVING_TEST_IN_PROGRESS' ||
    status === 'DRIVING_TEST_SUBMITTED' ||
    status === 'DRIVING_TEST_PENDING_APPROVAL' ||
    status === 'DRIVING_TEST_RETEST_REQUIRED' ||
    ONBOARDING_ACTIVE_STATUSES.includes(status)
  );
};

export const isOnboardingCompleted = (user: any): boolean => {
  if (!user) return false;
  const status = (user.onboarding_status || '').toUpperCase();

  if (status && INTERMEDIATE_ONBOARDING_STATUSES.includes(status)) {
    return false;
  }
  if (ONBOARDING_ACTIVE_STATUSES.includes(status)) {
    return true;
  }
  if (user.onboarding_completed === true) {
    return true;
  }
  if (user.status === 'active' && !status) {
    return true;
  }
  return false;
};

export const getOnboardingGate = async (
  driverId?: string
): Promise<OnboardingGateState | null> => {
  if (!driverId) return null;
  try {
    const raw = await storage.get(ONBOARDING_GATE_STORAGE_KEY);
    if (raw && typeof raw === 'object' && String(raw.driverId) === String(driverId)) {
      return raw as OnboardingGateState;
    }
  } catch {
    // ignore storage errors
  }
  return null;
};

export const updateOnboardingGate = async (
  driverId: string | undefined,
  patch: Partial<Omit<OnboardingGateState, 'driverId' | 'updatedAt'>>
): Promise<void> => {
  if (!driverId) return;
  try {
    const existing = await getOnboardingGate(driverId);
    const next: OnboardingGateState = {
      ...(existing || {}),
      ...patch,
      driverId: String(driverId),
      updatedAt: Date.now(),
    };
    await storage.set(ONBOARDING_GATE_STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
};

const STAGE_DONE_STATUSES = ['APPROVED', 'COMPLETED', 'VERIFIED', 'PASSED'];
const DRIVING_TEST_DONE_STATUSES = [
  'COMPLETED',
  'APPROVED',
  'PASSED',
  'SUBMITTED',
  'PENDING_APPROVAL',
];

export const shouldCheckBackendStages = (
  profile: any,
  currentUser?: any,
  localGate?: OnboardingGateState | null
): boolean => {
  if (!profile) return false;
  const totalTrips = Number(profile.total_trips ?? profile.trips_count ?? currentUser?.total_trips ?? 0);
  if (totalTrips > 0 || localGate?.finalApproved === true) {
    return false;
  }

  const rawStatus = (profile.onboarding_status || profile.onboardingStatus || '').toUpperCase();
  const isCompletedLike =
    ONBOARDING_ACTIVE_STATUSES.includes(rawStatus) ||
    profile.onboarding_completed === true ||
    profile.status === 'active';

  const currentStatus = (currentUser?.onboarding_status || '').toUpperCase();
  const isWaitingDocs = currentStatus === 'DOCS_SUBMITTED' || rawStatus === 'DOCS_SUBMITTED';

  return isCompletedLike || isWaitingDocs;
};

export interface ResolveProfileStatusOptions {
  currentUser?: any;
  onboardingStatusData?: any;
  videoKycData?: any;
  localGate?: OnboardingGateState | null;
  allRequiredDocsVerified?: boolean;
  persistedStatus?: string;
}

/**
 * Resolves authoritative onboarding_status & onboarding_completed so premature
 * backend flags (e.g. setting ACTIVE / ONBOARDING_COMPLETED / onboarding_completed=true
 * right after document approval) cannot skip Video KYC or the Driving Test.
 */
export const resolveProfileOnboardingState = (
  profile: any,
  options: ResolveProfileStatusOptions = {}
): { onboarding_status: string; onboarding_completed: boolean } => {
  const rawStatus = (
    profile?.onboarding_status ||
    profile?.onboardingStatus ||
    options.persistedStatus ||
    ''
  ).toUpperCase();

  const currentStatus = (options.currentUser?.onboarding_status || '').toUpperCase();
  const rawKyc = profile?.kyc_status ?? options.currentUser?.kyc_status;
  const kycStr = (
    typeof rawKyc === 'object' ? rawKyc?.overallStatus : rawKyc || ''
  ).toUpperCase();

  const stages = options.onboardingStatusData?.stages;
  const videoKycStage = (
    stages?.videoKyc?.status ||
    options.videoKycData?.status ||
    ''
  ).toUpperCase();
  const drivingTestStage = (stages?.drivingTest?.status || '').toUpperCase();
  const drivingTestScore = stages?.drivingTest?.score;
  const finalApprovalStage = (stages?.finalApproval?.status || '').toUpperCase();

  const totalTrips = Number(
    profile?.total_trips ?? profile?.trips_count ?? options.currentUser?.total_trips ?? 0
  );
  const isLegacyVeteran = totalTrips > 0;

  const isCurrentlyMidOnboarding =
    (!!currentStatus && INTERMEDIATE_ONBOARDING_STATUSES.includes(currentStatus)) ||
    options.localGate?.inOnboarding === true;

  const POST_KYC_INTERMEDIATE_STATUSES = [
    'KYC_VERIFIED',
    'DRIVING_TEST_INTRO',
    'DRIVING_TEST_ELIGIBLE',
    'DRIVING_TEST_IN_PROGRESS',
    'DRIVING_TEST_SUBMITTED',
    'DRIVING_TEST_PENDING_APPROVAL',
    'DRIVING_TEST_RETEST_REQUIRED',
  ];

  const isKycLocallyOrCurrentDone =
    options.localGate?.kycVerified === true ||
    POST_KYC_INTERMEDIATE_STATUSES.includes(currentStatus);

  const isVideoKycDone =
    STAGE_DONE_STATUSES.includes(videoKycStage) || isKycLocallyOrCurrentDone;

  const isDrivingTestDone =
    DRIVING_TEST_DONE_STATUSES.includes(drivingTestStage) ||
    (drivingTestScore !== null && drivingTestScore !== undefined) ||
    options.localGate?.drivingTestCompleted === true ||
    ['DRIVING_TEST_SUBMITTED', 'DRIVING_TEST_PENDING_APPROVAL'].includes(currentStatus);

  const hasStageData = !!stages || !!options.videoKycData;
  const isVideoKycExplicitlyPending =
    hasStageData && !STAGE_DONE_STATUSES.includes(videoKycStage);
  const isDrivingTestExplicitlyPending = hasStageData && !isDrivingTestDone;

  const isFinalApproved =
    options.localGate?.finalApproved === true ||
    isLegacyVeteran ||
    (isVideoKycDone &&
      isDrivingTestDone &&
      (STAGE_DONE_STATUSES.includes(finalApprovalStage) ||
        (!finalApprovalStage &&
          (ONBOARDING_ACTIVE_STATUSES.includes(rawStatus) ||
            profile?.onboarding_completed === true))));

  const isBackendClaimingCompleteOrDocsApproved =
    ONBOARDING_ACTIVE_STATUSES.includes(rawStatus) ||
    profile?.onboarding_completed === true ||
    profile?.status === 'active' ||
    ['APPROVED', 'VERIFIED'].includes(rawStatus) ||
    kycStr === 'VERIFIED' ||
    !!options.allRequiredDocsVerified;

  // 1. Explicit intermediate status from backend
  if (rawStatus && INTERMEDIATE_ONBOARDING_STATUSES.includes(rawStatus)) {
    if (
      rawStatus === 'DOCS_SUBMITTED' &&
      (options.allRequiredDocsVerified ||
        profile?.status === 'active' ||
        profile?.onboarding_completed === true ||
        kycStr === 'VERIFIED')
    ) {
      return {
        onboarding_status: isVideoKycDone ? 'KYC_VERIFIED' : 'DOCUMENTS_VERIFIED',
        onboarding_completed: false,
      };
    }

    // Do not downgrade an in-progress Video KYC / Driving Test driver back to DOCUMENTS_APPROVED
    if (
      (rawStatus === 'DOCUMENTS_APPROVED' || rawStatus === 'DOCUMENTS_VERIFIED') &&
      isVideoKycDone
    ) {
      const preserved =
        isKycVerifiedUser({ onboarding_status: currentStatus }) &&
        !ONBOARDING_ACTIVE_STATUSES.includes(currentStatus)
          ? currentStatus
          : 'KYC_VERIFIED';
      return { onboarding_status: preserved, onboarding_completed: false };
    }

    return { onboarding_status: rawStatus, onboarding_completed: false };
  }

  // 2. Backend claims ACTIVE / ONBOARDING_COMPLETED / onboarding_completed=true / status='active'
  if (isBackendClaimingCompleteOrDocsApproved) {
    if (
      !isFinalApproved &&
      (isCurrentlyMidOnboarding ||
        isVideoKycExplicitlyPending ||
        isDrivingTestExplicitlyPending ||
        options.allRequiredDocsVerified)
    ) {
      if (!isVideoKycDone) {
        return { onboarding_status: 'DOCUMENTS_VERIFIED', onboarding_completed: false };
      }
      if (!isDrivingTestDone) {
        const preservedTestStatus = [
          'DRIVING_TEST_INTRO',
          'DRIVING_TEST_ELIGIBLE',
          'DRIVING_TEST_IN_PROGRESS',
          'DRIVING_TEST_RETEST_REQUIRED',
        ].includes(currentStatus)
          ? currentStatus
          : 'KYC_VERIFIED';
        return { onboarding_status: preservedTestStatus, onboarding_completed: false };
      }

      const stageFinalPending = [
        'PENDING',
        'PENDING_REVIEW',
        'UNDER_REVIEW',
        'PENDING_ADMIN_APPROVAL',
      ].includes(finalApprovalStage);
      if (!stageFinalPending && STAGE_DONE_STATUSES.includes(finalApprovalStage)) {
        return {
          onboarding_status: ONBOARDING_ACTIVE_STATUSES.includes(rawStatus)
            ? rawStatus
            : 'ACTIVE',
          onboarding_completed: true,
        };
      }
      return {
        onboarding_status:
          currentStatus === 'DRIVING_TEST_RETEST_REQUIRED'
            ? 'DRIVING_TEST_RETEST_REQUIRED'
            : 'DRIVING_TEST_PENDING_APPROVAL',
        onboarding_completed: false,
      };
    }

    if (
      ONBOARDING_ACTIVE_STATUSES.includes(rawStatus) ||
      profile?.onboarding_completed === true ||
      profile?.status === 'active'
    ) {
      return {
        onboarding_status: rawStatus || 'ACTIVE',
        onboarding_completed: true,
      };
    }

    return { onboarding_status: 'DOCUMENTS_VERIFIED', onboarding_completed: false };
  }

  // 3. Pre-docs or unset fallback
  return {
    onboarding_status: rawStatus || 'PHONE_VERIFIED',
    onboarding_completed: false,
  };
};

export const buildSanitizedProfileUpdate = (
  profile: any,
  options: ResolveProfileStatusOptions = {}
): Record<string, any> => {
  const safeProfile: Record<string, any> = { ...profile };
  const rawDocs = safeProfile.documents;
  if (Array.isArray(rawDocs)) {
    safeProfile.documents_data = rawDocs;
    delete safeProfile.documents;
  }

  const resolved = resolveProfileOnboardingState(profile, {
    ...options,
    allRequiredDocsVerified:
      options.allRequiredDocsVerified ??
      areRequiredDocumentsVerified(rawDocs || options.currentUser?.documents_data || options.currentUser?.documents),
  });

  safeProfile.onboarding_status = resolved.onboarding_status;
  safeProfile.onboarding_completed = resolved.onboarding_completed;
  return safeProfile;
};

export const getOnboardingStageKey = (user: any): string => {
  if (!user) return 'UNAUTHENTICATED';
  if (user.status === 'blocked' || user.status === 'suspended') return 'BLOCKED';
  if (isOnboardingCompleted(user)) return 'ACTIVE';

  const status = (user.onboarding_status || '').toUpperCase();
  if (!status || status === 'PHONE_VERIFIED') return 'PERSONAL_DETAILS';
  if (status === 'PROFILE_COMPLETED') return 'ADDRESS_DETAILS';
  if (status === 'ADDRESS_COMPLETED') return 'PRE_DOCS';
  if (status === 'DOCS_UPLOADING' || status === 'DOCS_REJECTED') return 'DOCS_UPLOAD';
  if (status === 'DOCS_SUBMITTED') return 'DOCS_WAITING';
  if (status === 'DOCUMENTS_APPROVED' || status === 'DOCUMENTS_VERIFIED') return 'DOCS_VERIFIED';
  if (
    status === 'VIDEO_KYC_WAITING' ||
    status === 'VIDEO_KYC_REQUESTED' ||
    status === 'VIDEO_KYC_RETRYING' ||
    status === 'VIDEO_KYC_PENDING_SCHEDULING' ||
    status === 'VIDEO_KYC_SCHEDULED'
  ) {
    return 'VIDEO_KYC_WAITING';
  }
  if (status === 'VIDEO_KYC_IN_PROGRESS') return 'VIDEO_KYC_CALL';
  if (
    status === 'KYC_VERIFIED' ||
    status === 'DRIVING_TEST_INTRO' ||
    status === 'DRIVING_TEST_ELIGIBLE'
  ) {
    return 'DRIVING_TEST_INTRO';
  }
  if (status === 'DRIVING_TEST_IN_PROGRESS') return 'DRIVING_TEST_IN_PROGRESS';
  if (
    status === 'DRIVING_TEST_SUBMITTED' ||
    status === 'DRIVING_TEST_PENDING_APPROVAL' ||
    status === 'DRIVING_TEST_RETEST_REQUIRED'
  ) {
    return 'DRIVING_TEST_POST';
  }

  return 'UNKNOWN';
};

export const getOnboardingStageRoute = (
  user: any,
  options?: { hasPendingDrivingTestCompletion?: boolean }
): string => {
  if (!user || !user.accessToken) return Auth_Nav;
  if (user.status === 'blocked' || user.status === 'suspended') return Blocked_Nav;

  if (isOnboardingCompleted(user)) {
    return Dashboard_Nav;
  }

  const status = (user.onboarding_status || '').toUpperCase();
  const hasIdentity = !!(user.first_name?.trim() && user.last_name?.trim());
  const hasAddress = !!(user.address?.street?.trim() && user.address?.city?.trim());

  if (status === 'PHONE_VERIFIED' || !status) {
    return PersonalDetails_Nav;
  }
  if (status === 'PROFILE_COMPLETED') {
    return AddressDetails_Nav;
  }
  if (status === 'ADDRESS_COMPLETED') {
    return hasAnyUploadedDocument(user) ? DocumentScreen_Nav : Onboarding_Nav;
  }
  if (
    status === 'DOCS_UPLOADING' ||
    status === 'DOCS_REJECTED' ||
    status === 'DOCS_SUBMITTED'
  ) {
    return DocumentScreen_Nav;
  }
  if (status === 'DOCUMENTS_APPROVED' || status === 'DOCUMENTS_VERIFIED') {
    return VerificationSuccessScreen_Nav;
  }
  if (
    status === 'VIDEO_KYC_WAITING' ||
    status === 'VIDEO_KYC_REQUESTED' ||
    status === 'VIDEO_KYC_RETRYING' ||
    status === 'VIDEO_KYC_PENDING_SCHEDULING' ||
    status === 'VIDEO_KYC_SCHEDULED'
  ) {
    return VideoKYCWaiting_Nav;
  }
  if (status === 'VIDEO_KYC_IN_PROGRESS') {
    return VideoKYCCall_Nav;
  }
  if (
    status === 'KYC_VERIFIED' ||
    status === 'DRIVING_TEST_INTRO' ||
    status === 'DRIVING_TEST_ELIGIBLE'
  ) {
    return DrivingTestIntro_Nav;
  }
  if (status === 'DRIVING_TEST_IN_PROGRESS') {
    return options?.hasPendingDrivingTestCompletion
      ? DrivingTestCompletion_Nav
      : LiveDrivingTest_Nav;
  }
  if (
    status === 'DRIVING_TEST_SUBMITTED' ||
    status === 'DRIVING_TEST_PENDING_APPROVAL' ||
    status === 'DRIVING_TEST_RETEST_REQUIRED'
  ) {
    return OnboardingFinalStatus_Nav;
  }

  if (!hasIdentity) return PersonalDetails_Nav;
  if (!hasAddress) return AddressDetails_Nav;
  return DocumentScreen_Nav;
};

const ALLOWED_SAVED_SCREENS_BY_STAGE: Record<string, string[]> = {
  PERSONAL_DETAILS: [PersonalDetails_Nav, 'HelpCenterScreen', 'FAQScreen', 'ChatbotScreen'],
  ADDRESS_DETAILS: [AddressDetails_Nav, 'HelpCenterScreen', 'FAQScreen', 'ChatbotScreen'],
  PRE_DOCS: [
    Onboarding_Nav,
    OnboardingSos_Nav,
    DocumentScreen_Nav,
    DocumentUploadScreen_Nav,
    'HelpCenterScreen',
    'FAQScreen',
    'ChatbotScreen',
  ],
  DOCS_UPLOAD: [
    DocumentScreen_Nav,
    DocumentUploadScreen_Nav,
    'HelpCenterScreen',
    'FAQScreen',
    'ChatbotScreen',
  ],
  DOCS_WAITING: [DocumentScreen_Nav, 'HelpCenterScreen', 'FAQScreen', 'ChatbotScreen'],
  DOCS_VERIFIED: [
    VerificationSuccessScreen_Nav,
    'HelpCenterScreen',
    'FAQScreen',
    'ChatbotScreen',
  ],
  VIDEO_KYC_WAITING: [VideoKYCWaiting_Nav],
  VIDEO_KYC_CALL: [VideoKYCCall_Nav],
  DRIVING_TEST_INTRO: [
    DrivingTestIntro_Nav,
    DeviceCompatibilityCheck_Nav,
    NearbyGroundSelection_Nav,
    MountCalibration_Nav,
    'HelpCenterScreen',
    'FAQScreen',
    'ChatbotScreen',
  ],
  DRIVING_TEST_IN_PROGRESS: [LiveDrivingTest_Nav, DrivingTestCompletion_Nav],
  DRIVING_TEST_POST: [
    OnboardingFinalStatus_Nav,
    DrivingTestResult_Nav,
    DeviceCompatibilityCheck_Nav,
    NearbyGroundSelection_Nav,
    MountCalibration_Nav,
    'HelpCenterScreen',
    'FAQScreen',
    'ChatbotScreen',
  ],
  ACTIVE: [
    Dashboard_Nav,
    'ScheduledRides',
    'ScheduledRideDetailsScreen',
    'ProfileDetailsScreen',
    'DriverPerformanceScreen',
    'EarningsScreen',
    'EarningsTransactionsScreen',
    'RideActivityScreen',
    'RideDetailScreen',
    'ProfileDocumentsScreen',
    'SosContactsScreen',
    'ProfileSettingsScreen',
    'HelpCenterScreen',
    'FAQScreen',
    'ContactSupportScreen',
    'AboutAppScreen',
    'EmergencySupportScreen',
    'LegalAgreementsScreen',
    'RechargePlanScreen',
    'RideWalletScreen',
    'WalletScreen',
    'AddMoneyScreen',
    'TransactionHistoryScreen',
    'TransactionDetailScreen',
    'WalletPinSetupScreen',
    'ReferEarnScreen',
    'ChatScreen',
    'ChatbotScreen',
    'ChatHistoryScreen',
    'TicketChatScreen',
  ],
};

const sanitizeParams = (params: any): Record<string, any> | undefined => {
  if (!params || typeof params !== 'object') return undefined;
  try {
    return JSON.parse(JSON.stringify(params));
  } catch {
    return undefined;
  }
};

export const extractTopRouteFromState = (
  navState: any
): { name: string; params?: Record<string, any>; tabName?: string } | null => {
  if (!navState || !Array.isArray(navState.routes) || navState.routes.length === 0) {
    return null;
  }

  const index = typeof navState.index === 'number' ? navState.index : navState.routes.length - 1;
  const activeRoute = navState.routes[index];
  if (!activeRoute?.name) return null;

  if (activeRoute.name === Dashboard_Nav && activeRoute.state) {
    const tabState = activeRoute.state;
    const tabIdx = typeof tabState.index === 'number' ? tabState.index : 0;
    const activeTab = tabState.routes?.[tabIdx]?.name;
    return {
      name: Dashboard_Nav,
      tabName: activeTab && DRIVER_TAB_NAMES.has(activeTab) ? activeTab : 'Home',
    };
  }

  return {
    name: activeRoute.name,
    params: sanitizeParams(activeRoute.params),
  };
};

export const saveLastRoute = async (user: any, navState: any): Promise<void> => {
  if (!user?.accessToken || !user?.driverId) return;

  const extracted = extractTopRouteFromState(navState);
  if (!extracted || NON_RESTORABLE_SCREENS.has(extracted.name)) return;

  const stageKey = getOnboardingStageKey(user);
  const allowedForStage = ALLOWED_SAVED_SCREENS_BY_STAGE[stageKey];
  if (allowedForStage && !allowedForStage.includes(extracted.name)) {
    return;
  }

  const payload: SavedRouteState = {
    name: extracted.name,
    params: extracted.params,
    tabName: extracted.tabName,
    stageKey,
    driverId: String(user.driverId),
    savedAt: Date.now(),
  };

  await storage.set(LAST_ROUTE_STORAGE_KEY, payload);
};

export const getRestoredRoutes = (
  user: any,
  savedRoute: SavedRouteState | null,
  options?: { hasPendingDrivingTestCompletion?: boolean }
): RestoredRouteItem[] => {
  const stageRoute = getOnboardingStageRoute(user, options);
  const stageKey = getOnboardingStageKey(user);

  if (!savedRoute || !user?.driverId) {
    return [{ name: stageRoute }];
  }

  if (String(savedRoute.driverId) !== String(user.driverId)) {
    return [{ name: stageRoute }];
  }

  if (savedRoute.stageKey !== stageKey) {
    return [{ name: stageRoute }];
  }

  const allowedScreens = ALLOWED_SAVED_SCREENS_BY_STAGE[stageKey] || [];
  if (!allowedScreens.includes(savedRoute.name)) {
    return [{ name: stageRoute }];
  }

  // Never reopen onto MountCalibration without ground params or DocumentUpload without doc
  if (savedRoute.name === DocumentUploadScreen_Nav && !savedRoute.params?.doc) {
    return [{ name: DocumentScreen_Nav }];
  }
  if (savedRoute.name === MountCalibration_Nav && !savedRoute.params?.groundInfo) {
    return [{ name: NearbyGroundSelection_Nav }];
  }

  // Pending completion always takes precedence in DRIVING_TEST_IN_PROGRESS
  if (
    stageKey === 'DRIVING_TEST_IN_PROGRESS' &&
    options?.hasPendingDrivingTestCompletion
  ) {
    return [{ name: DrivingTestCompletion_Nav }];
  }

  if (savedRoute.name === Dashboard_Nav) {
    return [
      {
        name: Dashboard_Nav,
        params:
          savedRoute.tabName && savedRoute.tabName !== 'Home'
            ? { screen: savedRoute.tabName }
            : undefined,
      },
    ];
  }

  // If saved screen is already the stage root screen
  if (savedRoute.name === stageRoute) {
    return [{ name: savedRoute.name, params: savedRoute.params }];
  }

  // Otherwise build a clean 2-step stack [stageRoot, savedSubScreen] so Back works cleanly
  const baseScreen =
    savedRoute.name === DocumentUploadScreen_Nav
      ? DocumentScreen_Nav
      : stageRoute;

  if (baseScreen === savedRoute.name) {
    return [{ name: savedRoute.name, params: savedRoute.params }];
  }

  return [
    { name: baseScreen },
    { name: savedRoute.name, params: savedRoute.params },
  ];
};
