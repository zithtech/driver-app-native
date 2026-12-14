import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { storage } from '../service/utils/storage';
import {
    useGetDriverByIdQuery,
    useGetActiveTripQuery,
    useLazyGetTripByIdQuery,
    useLazyGetOnboardingFinalStatusQuery,
    useLazyGetVideoKycStatusQuery,
} from '../service/driverApi';
import { useGetMeQuery } from '../service/userApi';
import { setUser, clearUser } from '../redux/userSlice';
import { setCurrentRide, setMyAcceptedRideId } from '../redux/rideSlice';
import { RootState } from '../redux/store';
import {
    areRequiredDocumentsVerified,
    getOnboardingGate,
    LAST_ROUTE_STORAGE_KEY,
    ONBOARDING_GATE_STORAGE_KEY,
    OnboardingGateState,
    PENDING_DRIVING_TEST_COMPLETION_KEY,
    resolveProfileOnboardingState,
    SavedRouteState,
    shouldCheckBackendStages,
} from '../utils/onboardingNavigation';

export const useAuthBootstrap = () => {
    const dispatch = useDispatch();
    const mountedRef = useRef(true);

    const [isBootstrapping, setIsBootstrapping] = useState(true);
    const [profileProcessed, setProfileProcessed] = useState(false);
    const [tripProcessed, setTripProcessed] = useState(false);
    const [minTimeElapsed, setMinTimeElapsed] = useState(false);
    const [storageChecked, setStorageChecked] = useState(false);
    const [savedRoute, setSavedRoute] = useState<SavedRouteState | null>(null);
    const [hasPendingDrivingTestCompletion, setHasPendingDrivingTestCompletion] = useState(false);
    const initialBootstrapDoneRef = useRef(false);
    const localGateRef = useRef<OnboardingGateState | null>(null);

    const [getTripById] = useLazyGetTripByIdQuery();
    const [getOnboardingFinalStatus] = useLazyGetOnboardingFinalStatusQuery();
    const [getVideoKycStatus] = useLazyGetVideoKycStatusQuery();

    // Cleanup on unmount
    useEffect(() => {
        return () => { mountedRef.current = false; };
    }, []);

    // Enforce minimum splash screen display time
    useEffect(() => {
        const timer = setTimeout(() => {
            if (mountedRef.current) { setMinTimeElapsed(true); }
        }, 500);

        // 🛡️ Safety fallback: Force unlock after 10s if the API hangs
        const maxTimer = setTimeout(() => {
            if (mountedRef.current && (!profileProcessed || isBootstrapping)) {
                console.warn('[AuthBootstrap] ⏰ API timed out after 10s, forcing unlock');
                setProfileProcessed(true);
                setIsBootstrapping(false);
            }
        }, 10000);

        // 🛡️ Safety fallback for tripProcessed: Force unlock after 15s
        const tripMaxTimer = setTimeout(() => {
            if (mountedRef.current && !tripProcessed) {
                console.warn('[AuthBootstrap] ⏰ Trip rehydration timed out after 15s, forcing tripProcessed');
                setTripProcessed(true);
            }
        }, 15000);

        return () => {
            clearTimeout(timer);
            clearTimeout(maxTimer);
            clearTimeout(tripMaxTimer);
        };
    }, [profileProcessed, isBootstrapping, tripProcessed]);

    // Phase 1: Load tokens from secure storage into Redux
    useEffect(() => {
        const bootstrap = async () => {
            try {
                const [accessToken, refreshToken, storedDriverId, lastRoute, pendingCompletion, gateState] = await Promise.all([
                    storage.getAccessToken(),
                    storage.getRefreshToken(),
                    storage.getDriverId(),
                    storage.get(LAST_ROUTE_STORAGE_KEY),
                    storage.get(PENDING_DRIVING_TEST_COMPLETION_KEY),
                    storage.get(ONBOARDING_GATE_STORAGE_KEY),
                ]);

                console.log('[AuthBootstrap] Phase 1 — Storage read:',
                    'hasAccessToken:', !!accessToken,
                    '| hasRefreshToken:', !!refreshToken,
                    '| storedDriverId:', storedDriverId || 'NULL',
                    '| lastRoute:', lastRoute?.name || 'NULL',
                    '| hasPendingCompletion:', !!pendingCompletion?.sessionId,
                );

                if (!mountedRef.current) { return; }

                if (lastRoute && typeof lastRoute === 'object' && lastRoute.name) {
                    setSavedRoute(lastRoute as SavedRouteState);
                }
                if (pendingCompletion && pendingCompletion.sessionId) {
                    setHasPendingDrivingTestCompletion(true);
                }
                if (gateState && typeof gateState === 'object' && gateState.driverId) {
                    localGateRef.current = gateState as OnboardingGateState;
                }

                if (accessToken) {
                    // 🛡️ Only include fields that have actual values — never pass undefined
                    const payload: Record<string, any> = { accessToken };
                    if (refreshToken) { payload.refreshToken = refreshToken; }
                    if (storedDriverId) { payload.driverId = storedDriverId; }

                    dispatch(setUser(payload));
                } else {
                    console.log('[AuthBootstrap] No accessToken → clearing user');
                    dispatch(clearUser());
                }
            } catch (e) {
                console.error('[AuthBootstrap] Storage read failed:', e);
                if (mountedRef.current) {
                    dispatch(clearUser());
                }
            } finally {
                if (mountedRef.current) {
                    setStorageChecked(true);
                }
            }
        };
        bootstrap();
    }, [dispatch]);

    // Track token — reset profileProcessed on token change (handles re-login)
    const user = useSelector((state: RootState) => state.userSlice.user);
    const userRef = useRef(user);
    useEffect(() => { userRef.current = user; }, [user]);

    const reduxToken = user?.accessToken;
    const prevTokenRef = useRef(reduxToken);

    useEffect(() => {
        if (prevTokenRef.current !== reduxToken) {
            prevTokenRef.current = reduxToken;
            if (reduxToken) {
                setProfileProcessed(false);
            }
        }
    }, [reduxToken]);

    // Profile rehydration logic
    const driverIdFromRedux = user?.driverId;
    const existingLanguage = user?.language;
    
    // 🛡️ Track current language & persisted status in Refs to avoid dependency loops in profile effects
    const languageRef = useRef(existingLanguage);
    const persistedOnboardingStatusRef = useRef(user?.onboarding_status);
    useEffect(() => {
        if (existingLanguage) {
            languageRef.current = existingLanguage;
        }
    }, [existingLanguage]);
    useEffect(() => {
        if (user?.onboarding_status) {
            persistedOnboardingStatusRef.current = user.onboarding_status;
        }
    }, [user?.onboarding_status]);

    // 🛡️ Log only once per mount/change to reduce console noise
    useEffect(() => {
        if (driverIdFromRedux) {
            console.log('[AuthBootstrap] Driver ID detected:', driverIdFromRedux);
        }
    }, [driverIdFromRedux]);

    // Fallback: If driverId is missing, try getMe to retrieve it
    const { data: meData, isSuccess: isMeSuccess, error: meError } = useGetMeQuery(undefined, {
        skip: !reduxToken || !!driverIdFromRedux,
    });

    /**
     * 🛡️ PRODUCTION-READY NORMALIZATION
     * Standardizes all fields to match the backend (snake_case) exactly.
     */
    const normalizeProfile = (raw: any): Record<string, any> => {
        if (!raw) return {};

        const resolveImageUrl = (img: any): string | undefined => {
            if (!img) return undefined;
            if (typeof img === 'string') {
                const trimmed = img.trim();
                if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'undefined') {
                    return undefined;
                }
                if (trimmed.startsWith('{')) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        return parsed.url || parsed.front || trimmed;
                    } catch (e) { return trimmed; }
                }
                return trimmed;
            }
            if (typeof img === 'object') {
                return img.url || img.front || undefined;
            }
            return undefined;
        };

        // 1. Resolve driver_id
        const driver_id = raw.driverId || raw.driver_id || raw.id || driverIdFromRedux;

        // 2. Resolve Profile Picture (check all possible variants)
        let profile_picture = resolveImageUrl(
            raw.profile_picture || 
            raw.profile_pic_url || 
            raw.profilePicUrl || 
            raw.profileImage || 
            raw.avatar
        );

        // 3. Resolve Availability (isOnline / driverStatus)
        const isOnline = 
            raw.availability?.online === true || 
            raw.is_online === true || 
            raw.isOnline === true || 
            false;
        
        const driverStatus = raw.availability?.status || (isOnline ? 'ONLINE' : 'OFFLINE');

        // 4. Resolve Address
        const address = {
            street: raw.address?.street || '',
            city: raw.address?.city || '',
            district: raw.address?.district || '',
            state: raw.address?.state || '',
            country: raw.address?.country || 'India',
            pincode: raw.address?.pincode || '',
        };

        // 5. Resolve Documents (Convert array to Record for easy UI access)
        const documents: Record<string, any> = {};
        if (Array.isArray(raw.documents)) {
            raw.documents.forEach((doc: any) => {
                const type = doc.document_type || doc.documentType;
                if (type) {
                    documents[type] = {
                        status: doc.status || doc.license_status || doc.licenseStatus,
                        preview: resolveImageUrl(doc.document_url || doc.documentUrl),
                        rejection_reason: doc.rejection_reason || doc.remarks || doc.status_reason
                    };
                }
            });
        }

        // Final fallback for profile_picture from documents if still missing
        if (!profile_picture) {
            profile_picture = 
                documents.profile_selfie?.preview || 
                documents.PROFILE_SELFIE?.preview ||
                documents.Profile_Selfie?.preview || 
                documents['Profile Selfie']?.preview ||
                documents.profileSelfie?.preview;
        }

        const initialResolved = resolveProfileOnboardingState(raw, {
            currentUser: userRef.current,
            localGate: localGateRef.current,
            allRequiredDocsVerified: areRequiredDocumentsVerified(raw.documents || documents),
            persistedStatus: persistedOnboardingStatusRef.current,
        });

        let resolvedOnboardingStatus = initialResolved.onboarding_status;
        if (resolvedOnboardingStatus === 'ADDRESS_COMPLETED' && Object.keys(documents).length > 0) {
            resolvedOnboardingStatus = 'DOCS_UPLOADING';
        }

        const normalized: Record<string, any> = {
            ...raw,
            driverId: driver_id, 
            driver_id: driver_id,
            profile_picture: profile_picture || raw.profile_picture || raw.profile_pic_url || raw.profilePicUrl,
            profile_pic_url: profile_picture || raw.profile_picture || raw.profile_pic_url || raw.profilePicUrl,
            isOnline,
            driverStatus,
            address,
            documents,
            documents_data: Array.isArray(raw.documents) ? raw.documents : raw.documents_data,
            // 🛡️ PRODUCTION-READY MAPPING: Resolve camelCase vs snake_case conflicts
            first_name: raw.first_name || raw.firstName || '',
            last_name: raw.last_name || raw.lastName || '',
            full_name: raw.full_name || raw.fullName || `${raw.first_name || ''} ${raw.last_name || ''}`.trim() || '',
            onboarding_status: resolvedOnboardingStatus,
            onboarding_completed: initialResolved.onboarding_completed,
            phone_number: raw.phone_number || raw.phoneNumber || '',
            rating: raw.rating || raw.driver_rating || 0,
            total_trips: raw.total_trips || raw.trips_count || 0,
        };

        console.log(`[AuthBootstrap] Normalized profile for ${normalized.driverId}:`, {
            full_name: normalized.full_name,
            profile_picture: normalized.profile_picture,
            hasDocuments: Object.keys(normalized.documents).length > 0
        });

        // 🛡️ DEBUG LOG: Log resolved profile info
        console.log('[AuthBootstrap] Normalized profile:', {
            id: normalized.driverId,
            name: normalized.full_name,
            hasImage: !!normalized.profile_picture
        });
        
        return normalized;
    };


    useEffect(() => {
        if (meError && __DEV__) {
            const errorMessage = 'data' in meError ? JSON.stringify(meError.data) : 'Unknown Error';
            console.warn('[AuthBootstrap] /auth/me failed status:', (meError as any)?.status, '| data:', errorMessage);
        }

        if (isMeSuccess && meData) {
            const raw = meData?.data?.userData || meData?.data;
            const normalized = normalizeProfile(raw);

            console.log('[AuthBootstrap] /auth/me normalized:', JSON.stringify(normalized));

            if (normalized.driverId) {
                // 🛡️ Ensure we don't overwrite a locally selected language with a backend default during onboarding
                dispatch(setUser({ 
                    ...normalized, 
                    language: languageRef.current || normalized.language 
                }));
                if (!driverIdFromRedux) {
                    storage.setDriverId(normalized.driverId);
                }
            }
        }
    }, [isMeSuccess, meData, meError, driverIdFromRedux, dispatch]);

    const bootstrapRaw = meData?.data?.userData || meData?.data;
    const activeDriverId = driverIdFromRedux || bootstrapRaw?.driverId || bootstrapRaw?.driver_id || bootstrapRaw?.id;

    const { data, error, isSuccess } = useGetDriverByIdQuery(activeDriverId as string, {
        skip: !reduxToken || !activeDriverId,
    });

    useEffect(() => {
        if (!mountedRef.current) { return; }
        let cancelled = false;

        if (isSuccess && data?.data) {
            const finalizeProfile = async () => {
                const rawProfile = data.data;
                const normalized = normalizeProfile(rawProfile);
                const dId = normalized.driverId;

                let localGate = localGateRef.current;
                if (dId && (!localGate || String(localGate.driverId) !== String(dId))) {
                    localGate = await getOnboardingGate(dId);
                    localGateRef.current = localGate;
                }

                let onboardingStatusData: any = null;
                let videoKycData: any = null;

                if (dId && shouldCheckBackendStages(rawProfile, userRef.current, localGate)) {
                    const [stageRes, kycRes] = await Promise.allSettled([
                        getOnboardingFinalStatus({ driverId: dId }, true).unwrap(),
                        getVideoKycStatus({ driverId: dId }, true).unwrap(),
                    ]);
                    if (stageRes.status === 'fulfilled') {
                        onboardingStatusData = stageRes.value?.data || stageRes.value;
                    }
                    if (kycRes.status === 'fulfilled') {
                        videoKycData = kycRes.value?.data || kycRes.value;
                    }
                }

                if (cancelled || !mountedRef.current) { return; }

                const resolved = resolveProfileOnboardingState(rawProfile, {
                    currentUser: userRef.current,
                    onboardingStatusData,
                    videoKycData,
                    localGate,
                    allRequiredDocsVerified: areRequiredDocumentsVerified(
                        rawProfile.documents || normalized.documents
                    ),
                    persistedStatus: persistedOnboardingStatusRef.current,
                });

                let finalOnboardingStatus = resolved.onboarding_status;
                if (
                    finalOnboardingStatus === 'ADDRESS_COMPLETED' &&
                    Object.keys(normalized.documents || {}).length > 0
                ) {
                    finalOnboardingStatus = 'DOCS_UPLOADING';
                }

                console.log(
                    '[AuthBootstrap] ✅ Profile normalized → driverId:',
                    dId,
                    '| status:',
                    finalOnboardingStatus,
                    '| completed:',
                    resolved.onboarding_completed,
                );

                dispatch(setUser({
                    ...normalized,
                    onboarding_status: finalOnboardingStatus,
                    onboarding_completed: resolved.onboarding_completed,
                    language: languageRef.current || normalized.language,
                }));

                if (dId) {
                    storage.setDriverId(dId);
                }

                setProfileProcessed(true);
            };

            finalizeProfile();
            return () => {
                cancelled = true;
            };
        } else if (error) {
            const isNetworkError = 'status' in error && error.status === 'FETCH_ERROR';
            if (isNetworkError) {
                console.warn('[AuthBootstrap] ❌ Backend unreachable (FETCH_ERROR)');
            } else {
                const safeErr: any = { status: (error as any)?.status };
                if ((error as any)?.data) safeErr.data = (error as any).data;
                console.error('[AuthBootstrap] ❌ Profile fetch error:', JSON.stringify(safeErr));
            }

            setProfileProcessed(true);
        }
    }, [data, error, isSuccess, dispatch, activeDriverId, getOnboardingFinalStatus, getVideoKycStatus]);

    /* ================= TRIP REHYDRATION ================= */
    const { 
        data: activeTripData, 
        isSuccess: isActiveTripSuccess,
        isError: isActiveTripError,
        isFetching: isActiveTripFetching
    } = useGetActiveTripQuery(activeDriverId as string, {
        skip: !reduxToken || !activeDriverId || !profileProcessed,
    });

    const currentRide = useSelector((state: RootState) => state.ride.currentRide);
    const currentRideRef = useRef(currentRide);
    useEffect(() => { currentRideRef.current = currentRide; }, [currentRide]);

    useEffect(() => {
        let validTripData = null;
        if (activeTripData?.data) {
            if (Array.isArray(activeTripData.data) && activeTripData.data.length > 0) {
                validTripData = activeTripData.data[0];
            } else if (!Array.isArray(activeTripData.data) && (activeTripData.data.trip_id || activeTripData.data.id)) {
                validTripData = activeTripData.data;
            }
        }

        if (isActiveTripSuccess && validTripData) {
            console.log('[AuthBootstrap] 🚖 Active trip found on server:', validTripData.trip_id || validTripData.id);
            dispatch(setCurrentRide(validTripData));
            setTripProcessed(true);
        } else if (isActiveTripError || (isActiveTripSuccess && !validTripData)) {
            const currentRideObj = currentRideRef.current as any;
            
            // 🛡️ OFFLINE FIRST: If there is a network error, ALWAYS trust local state. 
            // Never wipe the trip if the backend is unreachable.
            const isNetworkError = activeTripData === undefined && isActiveTripError;
            
            if (isNetworkError && currentRideObj) {
                console.log('[AuthBootstrap] 📡 Network error / Server unreachable. Trusting local persisted ride state.');
                setTripProcessed(true);
                return;
            }

            // 🛡️ RECOVERY FIX: Only clear currentRide if it's NOT a scheduled ride AND it's not a recently accepted live ride.
            const isPersistedScheduled = 
                currentRideObj?.booking_type === 'SCHEDULED' || 
                currentRideObj?.is_scheduled;
            
            const ACTIVE_STATUSES = [
                'ACCEPTED', 'ARRIVING', 'ARRIVED',
                'VERIFICATION_PENDING', 'LIVE', 'STARTED', 'ON_TRIP',
                'WAITING', 'DAY_HALT', 'RETURN_STARTED',
                'DESTINATION_REACHED', 'RETURN_REACHED',
            ];
            const isRecentlyAcceptedLive = 
                currentRideObj && 
                ACTIVE_STATUSES.includes((currentRideObj.trip_status || currentRideObj.status || '').toUpperCase());
            
            if (!validTripData && !isPersistedScheduled && !isRecentlyAcceptedLive) {
                console.log('[AuthBootstrap] No active trip found on backend and not active locally, clearing currentRide');
                dispatch(setCurrentRide(null));
            } else if (isPersistedScheduled) {
                console.log('[AuthBootstrap] Preserving scheduled ride state... verifying with backend.');
                const tripId = currentRideObj?.trip_id || currentRideObj?.id;
                if (tripId) {
                    getTripById(tripId).unwrap().then((tripResponse) => {
                         const trip = tripResponse?.data || tripResponse;
                         const status = trip?.trip_status || trip?.status;
                         if (['CANCELLED', 'REJECTED', 'COMPLETED'].includes(status) || (trip?.driver_id !== activeDriverId && trip?.driver_details?.id !== activeDriverId)) {
                             console.log('[AuthBootstrap] ❌ Scheduled ride is no longer valid or assigned to this driver. Wiping it.');
                             dispatch(setCurrentRide(null));
                             dispatch(setMyAcceptedRideId(null));
                         } else {
                             console.log('[AuthBootstrap] ✅ Scheduled ride is still valid and assigned.');
                             dispatch(setCurrentRide(trip)); // refresh local state
                         }
                    }).catch(err => {
                         console.error('[AuthBootstrap] Error verifying scheduled ride:', err);
                    });
                }
            } else if (isRecentlyAcceptedLive) {
                console.log('[AuthBootstrap] Preserving live ride state during bootstrap to avoid race conditions.');
            }

            setTripProcessed(true);
        }
    }, [isActiveTripSuccess, isActiveTripError, activeTripData, dispatch]);

    // Ensure tripProcessed is reset if profile is re-processed (e.g. login)
    useEffect(() => {
        if (!profileProcessed) {
            setTripProcessed(false);
        }
    }, [profileProcessed]);

    // 🛡️ Cold-start bootstrap completion guard
    // Once cold-start bootstrap completes, isBootstrapping is NEVER set back to true at runtime.
    useEffect(() => {
        if (initialBootstrapDoneRef.current) return;
        if (!minTimeElapsed || !storageChecked) return;

        // If no token exists on startup after storage check, cold start bootstrap is done
        if (!reduxToken) {
            initialBootstrapDoneRef.current = true;
            setIsBootstrapping(false);
            return;
        }

        // If token exists, wait until profile and trip rehydration resolve (or their safety timeouts trigger)
        if (profileProcessed && tripProcessed) {
            initialBootstrapDoneRef.current = true;
            setIsBootstrapping(false);
        }
    }, [minTimeElapsed, storageChecked, reduxToken, profileProcessed, tripProcessed]);

    return {
        isBootstrapping: !initialBootstrapDoneRef.current && isBootstrapping,
        savedRoute,
        hasPendingDrivingTestCompletion,
    };
};
