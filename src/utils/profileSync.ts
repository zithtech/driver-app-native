import { driverApi } from '../service/driverApi';
import { setUser } from '../redux/userSlice';
import {
  areRequiredDocumentsVerified,
  buildSanitizedProfileUpdate,
  getOnboardingGate,
  shouldCheckBackendStages,
  updateOnboardingGate,
} from './onboardingNavigation';

export interface SyncProfileOptions {
  currentUser?: any;
  driverId?: string;
  remoteDocs?: any;
  dispatch: (action: any) => any;
}

/**
 * Fetches the authoritative driver profile and cross-checks onboarding stage
 * status (/drivers/onboarding-status & /kyc/video/status) so premature active/
 * completed flags after document verification do not bypass Video KYC or Driving Test.
 */
export const syncAuthoritativeDriverProfile = async ({
  currentUser,
  driverId,
  remoteDocs,
  dispatch,
}: SyncProfileOptions): Promise<Record<string, any> | null> => {
  const profileResult = await dispatch(
    driverApi.endpoints.getDriverProfile.initiate(undefined, { forceRefetch: true })
  ).unwrap();

  const profile = profileResult?.data || profileResult;
  if (!profile) return null;

  const resolvedDriverId =
    driverId || profile.driverId || profile.driver_id || profile.id || currentUser?.driverId;
  const localGate = await getOnboardingGate(resolvedDriverId);

  let onboardingStatusData: any = null;
  let videoKycData: any = null;

  if (resolvedDriverId && shouldCheckBackendStages(profile, currentUser, localGate)) {
    const [stageRes, kycRes] = await Promise.allSettled([
      dispatch(
        driverApi.endpoints.getOnboardingFinalStatus.initiate(
          { driverId: resolvedDriverId },
          { forceRefetch: true }
        )
      ).unwrap(),
      dispatch(
        driverApi.endpoints.getVideoKycStatus.initiate(
          { driverId: resolvedDriverId },
          { forceRefetch: true }
        )
      ).unwrap(),
    ]);

    if (stageRes.status === 'fulfilled') {
      onboardingStatusData = stageRes.value?.data || stageRes.value;
    }
    if (kycRes.status === 'fulfilled') {
      videoKycData = kycRes.value?.data || kycRes.value;
    }
  }

  const docsVerified = areRequiredDocumentsVerified(
    remoteDocs ||
      profile.documents ||
      currentUser?.documents_data ||
      currentUser?.documents
  );

  const safeProfile = buildSanitizedProfileUpdate(profile, {
    currentUser,
    onboardingStatusData,
    videoKycData,
    localGate,
    allRequiredDocsVerified: docsVerified,
  });

  if (
    safeProfile.onboarding_status === 'DOCUMENTS_APPROVED' ||
    safeProfile.onboarding_status === 'DOCUMENTS_VERIFIED'
  ) {
    await updateOnboardingGate(resolvedDriverId, {
      inOnboarding: true,
      docsVerified: true,
    });
  }

  dispatch(setUser(safeProfile));
  return safeProfile;
};
