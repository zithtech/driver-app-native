
import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';

/* ---------- NAVIGATION CONSTANTS ---------- */

import {
  Auth_Nav,
  Onboarding_Nav,
  OnboardingSos_Nav,
  Dashboard_Nav,
  PickupMapScreen_Nav,
  DriverPerformance_Nav,
  HelpCenter_Nav,
  FAQScreen_Nav,
  ContactSupport_Nav,
  AboutApp_Nav,
  EmergencySupport_Nav,
  LegalAgreements_Nav,
  DocumentScreen_Nav,
  DocumentUploadScreen_Nav,
  SmartSelfieScreen_Nav,
  PersonalDetails_Nav,
  AddressDetails_Nav,
  ProfileDetails_Nav,
  ProfileDocuments_Nav,
  SosContacts_Nav,
  PickupOTPScreen_Nav,
  DropMapScreen_Nav,
  WaitingScreen_Nav,
  ReturnTripMapScreen_Nav,
  ChatScreen_Nav,
  ChatbotScreen_Nav,
  ChatHistoryScreen_Nav,
  TicketChatScreen_Nav,
  MapTrackingScreen,
  MapSearchScreen,
  ScheduledRides_Nav,
  ScheduledRideDetails_Nav,
  Requests_Nav,
  Blocked_Nav,
  ReferEarn_Nav,
  VerificationSuccessScreen_Nav,
  VideoKYCWaiting_Nav,
  VideoKYCCall_Nav,
  DrivingTestIntro_Nav,
  DeviceCompatibilityCheck_Nav,
  NearbyGroundSelection_Nav,
  MountCalibration_Nav,
  LiveDrivingTest_Nav,
  DrivingTestCompletion_Nav,
  DrivingTestResult_Nav,
  OnboardingFinalStatus_Nav,
} from './navigations';

import { navigationRef } from './navigationRef';
import {
  getRestoredRoutes,
  isOnboardingCompleted,
  RestoredRouteItem,
} from '../utils/onboardingNavigation';

/* ---------- STACKS ---------- */

import AuthNavigation from './AuthNavigation';
import DriverTabs from './DriverTabs';

/* ---------- SCREENS ---------- */

import Onboarding from '../Screens/Onboarding/Onboarding';
import OnboardingSosScreen from '../Screens/Onboarding/OnboardingSosScreen';



import ScheduledRidesScreen from '../Screens/Requests/ScheduledRidesScreen';
import ScheduledRideDetailsScreen from '../Screens/Requests/ScheduledRideDetailsScreen';

import ProfileDetailsScreen from '../Screens/Profile/ProfileDetailsScreen';
import DriverPerformanceScreen from '../Screens/Profile/DriverPerformanceScreen';

import EarningsScreen from '../Screens/Profile/EarningsScreen';
import RideActivityScreen from '../Screens/Profile/RideActivityScreen';
import RideDetailScreen from '../Screens/Profile/RideDetailScreen';
import EarningsTransactionsScreen from '../Screens/Profile/EarningsTransactionsScreen';
import ProfileDocumentsScreen from '../Screens/Profile/ProfileDocumentsScreen';
import SosContactsScreen from '../Screens/Profile/SosContactsScreen';
import ProfileSettingsScreen from '../Screens/Profile/ProfileSettingsScreen';
import RechargePlanScreen from '../Screens/Profile/SubscriptionPlanScreen';
import RideWalletScreen from '../Screens/Profile/RideWalletScreen';
import RechargeSuccessScreen from '../Screens/Profile/RechargeSuccessScreen';

import WalletScreen from '../Screens/Profile/WalletScreen';
import AddMoneyScreen from '../Screens/Profile/AddMoneyScreen';
import TransactionHistoryScreen from '../Screens/Profile/TransactionHistoryScreen';
import TransactionDetailScreen from '../Screens/Profile/TransactionDetailScreen';
import WalletSuccessScreen from '../Screens/Profile/WalletSuccessScreen';
import WalletPinSetupScreen from '../Screens/Profile/WalletPinSetupScreen';
import ReferEarnScreen from '../Screens/Profile/ReferEarnScreen';
import PaymentFailedScreen from '../Screens/Profile/PaymentFailedScreen';

import PickupMapScreen from '../Screens/Requests/PickupMapScreen';
import PickupOTPScreen from '../Screens/Requests/PickupOTPScreen';
import DropMapScreen from '../Screens/Requests/DropMapScreen';
import WaitingScreen from '../Screens/Requests/WaitingScreen';
import ReturnTripMapScreen from '../Screens/Requests/ReturnTripMapScreen';
import PaymentCollectionScreen from '../Screens/Requests/PaymentCollectionScreen';

import HelpCenterScreen from '../Screens/Profile/Support/HelpCenterScreen';
import FAQScreen from "../Screens/Profile/Support/FAQScreen";
import ChatbotScreen from '../Screens/Profile/Support/ChatbotScreen';
import ChatHistoryScreen from '../Screens/Profile/Support/ChatHistoryScreen';
import TicketChatScreen from '../Screens/Profile/Support/TicketChatScreen';
import ContactSupportScreen from '../Screens/Profile/Support/ContactSupportScreen';
import AboutAppScreen from '../Screens/Profile/Support/AboutAppScreen';
import EmergencySupportScreen from '../Screens/Profile/Support/EmergencySupportScreen';
import LegalAgreementsScreen from '../Screens/Profile/Support/LegalAgreementsScreen';
import DocumentScreen from '../Screens/Auth/DocumentScreen';
import DocumentUploadScreen from '../Screens/Auth/DocumentUploadScreen';
import SmartSelfieScreen from '../Screens/Auth/SmartSelfieScreen';
import PersonalDetails from '../Screens/Auth/PersonalDetails';
import AddressDetails from '../Screens/Auth/AddressDetails';
import VerificationSuccessScreen from '../Screens/Auth/VerificationSuccessScreen';
import VideoKYCWaitingScreen from '../Screens/Auth/VideoKYCWaitingScreen';
import VideoKYCCallScreen from '../Screens/Auth/VideoKYCCallScreen';
import DrivingTestIntroScreen from '../Screens/DrivingTest/DrivingTestIntroScreen';
import DeviceCompatibilityCheckScreen from '../Screens/DrivingTest/DeviceCompatibilityCheckScreen';
import NearbyGroundSelectionScreen from '../Screens/DrivingTest/NearbyGroundSelectionScreen';
import MountCalibrationScreen from '../Screens/DrivingTest/MountCalibrationScreen';
import LiveDrivingTestScreen from '../Screens/DrivingTest/LiveDrivingTestScreen';
import DrivingTestCompletionScreen from '../Screens/DrivingTest/DrivingTestCompletionScreen';
import DrivingTestResultScreen from '../Screens/DrivingTest/DrivingTestResultScreen';
import OnboardingFinalStatusScreen from '../Screens/DrivingTest/OnboardingFinalStatusScreen';
import VehicleVerificationScreen from '../Screens/Requests/VehicleVerificationScreen';
import NavigationScreen from '../Screens/Navigation/NavigationScreen';
import ChatScreen from '../Screens/Chatscreen';
import BlockedScreen from '../Screens/Auth/BlockedScreen';

import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '../redux/store';
import { useAuthBootstrap } from '../hooks/useAuthBootstrap';
import AnimationWithImperativeApi from '../Screens/Splash/SplashScreen';
import { useCallback, useEffect, useRef } from 'react';
import { useAlert } from '../context/AlertContext';
import { useTranslation } from 'react-i18next';
import { useGetTripByIdQuery } from '../service/driverApi';
import { clearAcceptedRide } from '../redux/rideSlice';
import socketService from '../service/socketService';
import audioService from '../utils/audioService';
import { StackActions } from '@react-navigation/native';
import { globalEmitter, EVENTS as GLOBAL_EVENTS } from '../utils/EventEmitter';
import { FloatingOverlayService } from '../service/floatingOverlayService';

const Stack = createStackNavigator();

const RootNavigation = () => {
  // 1. Core Hooks (Always called, always in same order)
  const { isBootstrapping, savedRoute, hasPendingDrivingTestCompletion } = useAuthBootstrap();
  const user = useSelector((state: RootState) => state.userSlice.user);
  const currentRide = useSelector((state: RootState) => state.ride.currentRide);
  const dispatch = useDispatch();
  const { showAlert } = useAlert();
  const { t } = useTranslation();
  const isHandlingCancellation = useRef(false);
  const hasRestoredStackRef = useRef(false);

  const tripId = currentRide?.trip_id || (currentRide as any)?.id;
  const isAuthenticated = !!user?.accessToken;
  const onboardingStatus = user?.onboarding_status;

  // 2. API Hooks (RTK Query)
  const { data: tripData } = useGetTripByIdQuery(tripId || '', {
    skip: !tripId || !isAuthenticated,
    pollingInterval: 30000,
  });

  // 3. Callback Hooks
  const handleCancellation = useCallback((data: any) => {
    if (isHandlingCancellation.current) return;
    isHandlingCancellation.current = true;

    console.log('[RootNavigation] Trip cancellation detected:', data);

    const cancelledBy = data?.cancelledBy || 'USER';
    let voiceKey = 'rider_cancelled_voice';
    let msgKey = 'rider_cancelled_msg';

    if (cancelledBy === 'DRIVER') {
      voiceKey = 'driver_cancelled_voice';
      msgKey = 'driver_cancelled_msg';
    } else if (cancelledBy === 'ADMIN') {
      voiceKey = 'admin_cancelled_voice';
      msgKey = 'admin_cancelled_msg';
    }

    // 1. Voice alert
    audioService.speak(t(voiceKey, 'The ride has been cancelled'));

    // 2. Clear Redux State Immediately
    dispatch(clearAcceptedRide());

    // Format detailed message for driver
    let displayMessage = t(msgKey) || 'The ride has been cancelled.';
    if (cancelledBy === 'USER') {
      if (data?.passengerName) {
        displayMessage = `Passenger ${data.passengerName} cancelled the ride.`;
      } else {
        displayMessage = `Passenger cancelled the ride.`;
      }
    }
    const cancelReason = data?.cancelReason || data?.reason;
    if (cancelReason) {
      displayMessage += `\nReason: ${cancelReason}`;
    }

    // 3. Show Alert and Redirect
    showAlert({
      title: t('ride_cancelled') || 'Ride Cancelled',
      message: displayMessage,
      singleButton: true,
      icon: 'close-circle-outline',
      onConfirm: () => {
        isHandlingCancellation.current = false; // Reset for future rides
        // Force immediate redirection for better UX
        if (navigationRef.isReady()) {
          navigationRef.dispatch(StackActions.replace(Dashboard_Nav));
        }
      }
    });
  }, [dispatch, showAlert, t]);

  // 2. Socket Listeners & Room Management
  useEffect(() => {
    if (!tripId || !isAuthenticated) return;

    // 📡 Global Room Management: Ensure we are always in the trip room
    console.log(`[RootNavigation] Ensuring driver is in room for trip: ${tripId}`);
    socketService.joinTripRoom(tripId, user?.driverId, 'DRIVER');

    console.log(`[RootNavigation] Monitoring active trip ${tripId} for cancellations...`);

    const events = [
        'trip_updated', 
        'TRIP_CANCELLED', 
        'rider_cancelled', 
        'SCHEDULED_RIDE_CANCELLED', 
        'trip_cancelled', 
        'CANCEL_RIDE',
        'RIDE_CANCELLED',
        'BOOKING_CANCELLED'
    ];

    const cancellationHandler = (data: any, eventName?: string) => {
      console.log(`[RootNavigation] Event reached cancellation handler: ${eventName}`, data);
      const status = data?.trip_status || data?.status;
      const isExplicitCancellationEvent = eventName && [
        'TRIP_CANCELLED', 
        'rider_cancelled', 
        'SCHEDULED_RIDE_CANCELLED', 
        'trip_cancelled', 
        'CANCEL_RIDE',
        'RIDE_CANCELLED',
        'BOOKING_CANCELLED'
      ].includes(eventName);

      if (isExplicitCancellationEvent || status === 'CANCELLED' || status === 'CANCEL' || status === 'MID_CANCELLED') {
        handleCancellation(data);
      }
    };

    events.forEach(event => {
      socketService.on(event, (data) => cancellationHandler(data, event));
    });

    // 📱 FCM Bridge: Handle cancellations received via Push Notifications
    const unsubscribeFCM = globalEmitter.on(GLOBAL_EVENTS.TRIP_CANCELLED, (data) => {
       console.log('[RootNavigation] Received cancellation via FCM bridge');
       handleCancellation(data);
    });

    return () => {
      console.log('[RootNavigation] Cleaning up listeners/room for trip:', tripId);
      events.forEach(event => socketService.off(event, cancellationHandler));
      unsubscribeFCM();
    };
  }, [tripId, user?.driverId, isAuthenticated, handleCancellation]);

  // 3. Polling Result Watcher
  useEffect(() => {
    if (tripData?.data) {
      const status = tripData.data.trip_status || tripData.data.status;
      if (status === 'CANCELLED' || status === 'CANCEL' || status === 'MID_CANCELLED') {
        handleCancellation(tripData.data);
      }
    }
  }, [tripData, handleCancellation]);

  // 4. Active Trip Recovery Redirect
  // After bootstrap finishes, if the Navigator already mounted on Dashboard
  // but we have an active trip, programmatically redirect to the correct screen.
  // This handles the race condition where initialRouteName was consumed before
  // the trip data arrived from the API.
  const hasRedirectedRef = useRef(false);
  const prevRideIdRef = useRef<string | null>(null);

  // Reset redirect flag when the ride changes (e.g. new trip accepted)
  useEffect(() => {
    const rideId = currentRide?.trip_id || (currentRide as any)?.id || null;
    if (rideId !== prevRideIdRef.current) {
      prevRideIdRef.current = rideId;
      hasRedirectedRef.current = false;
    }
  }, [currentRide]);

  useEffect(() => {
    // Only run after bootstrap is complete and we have a valid ride
    if (isBootstrapping || !currentRide || hasRedirectedRef.current) return;

    const rawStatus = (currentRide.trip_status || (currentRide as any).status || '').toUpperCase();
    
    // Skip if the trip is in a terminal/non-active state
    if (['COMPLETED', 'CANCELLED', 'CANCEL', 'MID_CANCELLED'].includes(rawStatus)) return;

    // Determine the expected screen for the current trip status
    const isScheduled = (currentRide as any)?.booking_type === 'SCHEDULED' || (currentRide as any)?.is_scheduled;
    let expectedScreen: string | null = null;

    if ((['ARRIVING', 'ARRIVED'].includes(rawStatus)) || (rawStatus === 'ACCEPTED' && !isScheduled)) {
      expectedScreen = PickupMapScreen_Nav;
    } else if (rawStatus === 'VERIFICATION_PENDING') {
      expectedScreen = 'VehicleVerificationScreen';
    } else if (['LIVE', 'STARTED', 'ON_TRIP'].includes(rawStatus)) {
      const isRoundTrip = (currentRide as any)?.ride_type === 'ROUND_TRIP' || (currentRide as any)?.ride_type === 'OUTSTATION_ROUND_TRIP';
      const hasFinishedFirstLeg = !!((currentRide as any)?.actual_drop_time || (currentRide as any)?.wait_started_at || (currentRide as any)?.waiting_started_at || (currentRide as any)?.return_started_at);
      if (isRoundTrip && hasFinishedFirstLeg) {
        expectedScreen = ReturnTripMapScreen_Nav;
      } else {
        expectedScreen = DropMapScreen_Nav;
      }
    } else if (rawStatus === 'WAITING' || rawStatus === 'DAY_HALT') {
      expectedScreen = WaitingScreen_Nav;
    } else if (rawStatus === 'RETURN_STARTED') {
      expectedScreen = ReturnTripMapScreen_Nav;
    } else if (rawStatus === 'DESTINATION_REACHED' || rawStatus === 'RETURN_REACHED') {
      expectedScreen = 'PaymentCollectionScreen';
    }

    if (!expectedScreen) return;

    // All known trip screen names — if we're already on one, don't redirect
    const TRIP_SCREENS = [
      PickupMapScreen_Nav, PickupOTPScreen_Nav, 'VehicleVerificationScreen',
      DropMapScreen_Nav, WaitingScreen_Nav, ReturnTripMapScreen_Nav,
      'PaymentCollectionScreen', 'NavigationScreen',
    ];

    // Retry mechanism: navigator might not be ready immediately after bootstrap
    let attempts = 0;
    const maxAttempts = 5;
    const tryRedirect = () => {
      attempts++;
      if (!navigationRef.isReady() || hasRedirectedRef.current) {
        if (attempts < maxAttempts) {
          setTimeout(tryRedirect, 300);
        }
        return;
      }

      const currentRoute = navigationRef.getCurrentRoute()?.name;
      console.log(`[RootNavigation] 🔍 Trip Recovery Check (attempt ${attempts}): currentRoute=${currentRoute}, expectedScreen=${expectedScreen}, status=${rawStatus}`);

      // If we're already on a trip screen, don't redirect
      if (currentRoute && TRIP_SCREENS.includes(currentRoute)) {
        console.log(`[RootNavigation] ✅ Already on trip screen: ${currentRoute}`);
        hasRedirectedRef.current = true;
        return;
      }

      // If we're on any non-trip screen (Dashboard, Home, tabs, etc.), redirect
      if (currentRoute && expectedScreen) {
        console.log(`[RootNavigation] 🔄 Trip Recovery Redirect: ${currentRoute} → ${expectedScreen} (status: ${rawStatus})`);
        hasRedirectedRef.current = true;
        navigationRef.dispatch(StackActions.replace(expectedScreen, { ride: currentRide }));
      }
    };

    const timer = setTimeout(tryRedirect, 500);
    return () => clearTimeout(timer);
  }, [isBootstrapping, currentRide]);

  // 4b. Video KYC & Driving Test Bootstrap Recovery: If app was killed/closed during any active stage
  useEffect(() => {
    if (isBootstrapping || !isAuthenticated || currentRide) return;

    const DRIVING_TEST_ACTIVE_SCREENS = [
      DrivingTestIntro_Nav,
      DeviceCompatibilityCheck_Nav,
      NearbyGroundSelection_Nav,
      MountCalibration_Nav,
      LiveDrivingTest_Nav,
      DrivingTestCompletion_Nav,
      DrivingTestResult_Nav,
      OnboardingFinalStatus_Nav,
    ];

    const SUPPORT_SCREENS = [HelpCenter_Nav, FAQScreen_Nav, ChatbotScreen_Nav];

    let targetRoute: string | null = null;
    let allowedScreens: string[] = [];

    if (isOnboardingCompleted(user)) {
      const ONBOARDING_ONLY_SCREENS = [
        PersonalDetails_Nav,
        AddressDetails_Nav,
        Onboarding_Nav,
        DocumentScreen_Nav,
        DocumentUploadScreen_Nav,
        SmartSelfieScreen_Nav,
        VerificationSuccessScreen_Nav,
        VideoKYCWaiting_Nav,
        VideoKYCCall_Nav,
        DrivingTestIntro_Nav,
        DeviceCompatibilityCheck_Nav,
        NearbyGroundSelection_Nav,
        MountCalibration_Nav,
        LiveDrivingTest_Nav,
        DrivingTestCompletion_Nav,
      ];
      let attempts = 0;
      const maxAttempts = 5;
      const tryDashboardRedirect = () => {
        attempts++;
        if (!navigationRef.isReady()) {
          if (attempts < maxAttempts) setTimeout(tryDashboardRedirect, 300);
          return;
        }
        const currentRoute = navigationRef.getCurrentRoute()?.name;
        if (currentRoute && ONBOARDING_ONLY_SCREENS.includes(currentRoute)) {
          console.log(`[RootNavigation] 🔄 Active User Redirect (${onboardingStatus}): ${currentRoute} → ${Dashboard_Nav}`);
          navigationRef.dispatch(StackActions.replace(Dashboard_Nav));
        }
      };
      const timer = setTimeout(tryDashboardRedirect, 400);
      return () => clearTimeout(timer);
    }

    if (onboardingStatus === 'DOCS_SUBMITTED') {
      targetRoute = DocumentScreen_Nav;
      allowedScreens = [DocumentScreen_Nav, ...SUPPORT_SCREENS];
    } else if (onboardingStatus === 'DOCS_REJECTED') {
      targetRoute = DocumentScreen_Nav;
      allowedScreens = [
        DocumentScreen_Nav,
        DocumentUploadScreen_Nav,
        SmartSelfieScreen_Nav,
        ...SUPPORT_SCREENS,
      ];
    } else if (onboardingStatus === 'DOCUMENTS_APPROVED' || onboardingStatus === 'DOCUMENTS_VERIFIED') {
      targetRoute = VerificationSuccessScreen_Nav;
      allowedScreens = [
        VerificationSuccessScreen_Nav,
        VideoKYCWaiting_Nav,
        VideoKYCCall_Nav,
        ...SUPPORT_SCREENS,
      ];
    } else if (onboardingStatus === 'VIDEO_KYC_IN_PROGRESS') {
      targetRoute = VideoKYCCall_Nav;
      allowedScreens = [VideoKYCCall_Nav];
    } else if (
      onboardingStatus === 'VIDEO_KYC_WAITING' ||
      onboardingStatus === 'VIDEO_KYC_REQUESTED' ||
      onboardingStatus === 'VIDEO_KYC_RETRYING' ||
      onboardingStatus === 'VIDEO_KYC_PENDING_SCHEDULING' ||
      onboardingStatus === 'VIDEO_KYC_SCHEDULED'
    ) {
      targetRoute = VideoKYCWaiting_Nav;
      allowedScreens = [VideoKYCWaiting_Nav, VideoKYCCall_Nav, ...SUPPORT_SCREENS];
    } else if (onboardingStatus === 'DRIVING_TEST_IN_PROGRESS') {
      targetRoute = hasPendingDrivingTestCompletion
        ? DrivingTestCompletion_Nav
        : LiveDrivingTest_Nav;
      allowedScreens = [LiveDrivingTest_Nav, DrivingTestCompletion_Nav, DrivingTestResult_Nav];
    } else if (
      onboardingStatus === 'DRIVING_TEST_SUBMITTED' ||
      onboardingStatus === 'DRIVING_TEST_PENDING_APPROVAL'
    ) {
      targetRoute = OnboardingFinalStatus_Nav;
      allowedScreens = [OnboardingFinalStatus_Nav, DrivingTestResult_Nav, ...SUPPORT_SCREENS];
    } else if (onboardingStatus === 'DRIVING_TEST_RETEST_REQUIRED') {
      targetRoute = OnboardingFinalStatus_Nav;
      allowedScreens = [
        OnboardingFinalStatus_Nav,
        DrivingTestResult_Nav,
        DeviceCompatibilityCheck_Nav,
        NearbyGroundSelection_Nav,
        MountCalibration_Nav,
        LiveDrivingTest_Nav,
        DrivingTestCompletion_Nav,
        ...SUPPORT_SCREENS,
      ];
    } else if (
      onboardingStatus === 'KYC_VERIFIED' ||
      onboardingStatus === 'DRIVING_TEST_INTRO' ||
      onboardingStatus === 'DRIVING_TEST_ELIGIBLE'
    ) {
      targetRoute = DrivingTestIntro_Nav;
      allowedScreens = [...DRIVING_TEST_ACTIVE_SCREENS, ...SUPPORT_SCREENS];
    }

    if (!targetRoute) return;

    let attempts = 0;
    const maxAttempts = 5;
    const tryRecoveryRedirect = () => {
      attempts++;
      if (!navigationRef.isReady()) {
        if (attempts < maxAttempts) {
          setTimeout(tryRecoveryRedirect, 300);
        }
        return;
      }

      const currentRoute = navigationRef.getCurrentRoute()?.name;
      if (currentRoute && !allowedScreens.includes(currentRoute)) {
        console.log(`[RootNavigation] 🔄 Stage Recovery Redirect (${onboardingStatus}): ${currentRoute} → ${targetRoute}`);
        navigationRef.dispatch(StackActions.replace(targetRoute));
      }
    };

    const timer = setTimeout(tryRecoveryRedirect, 400);
    return () => clearTimeout(timer);
  }, [isBootstrapping, isAuthenticated, onboardingStatus, user, currentRide, hasPendingDrivingTestCompletion]);

  // 5. Floating Overlay Sync
  useEffect(() => {
    if (!isAuthenticated) {
      FloatingOverlayService.stop();
      return;
    }

    if (currentRide) {
      const rawStatus = (currentRide.trip_status || (currentRide as any).status || '').toUpperCase();
      
      if (['ARRIVING', 'ARRIVED', 'ACCEPTED'].includes(rawStatus)) {
         FloatingOverlayService.updateState('INCOMING_RIDE');
         FloatingOverlayService.start('INCOMING_RIDE');
      } else if (['LIVE', 'STARTED', 'ON_TRIP'].includes(rawStatus)) {
         FloatingOverlayService.updateState('ACTIVE_TRIP');
         FloatingOverlayService.start('ACTIVE_TRIP');
      } else if (rawStatus === 'WAITING' || rawStatus === 'DAY_HALT') {
         FloatingOverlayService.updateState('ROUND_TRIP_WAITING');
         FloatingOverlayService.start('ROUND_TRIP_WAITING');
      } else {
         FloatingOverlayService.updateState('DEFAULT');
         FloatingOverlayService.start('DEFAULT');
      }
    } else if (user?.isOnline) {
      FloatingOverlayService.start('DEFAULT');
    } else {
      FloatingOverlayService.stop();
    }
  }, [isAuthenticated, currentRide, user?.isOnline]);

  useEffect(() => {
    const subscription = FloatingOverlayService.onTap(() => {
      console.log('[RootNavigation] Floating Button Tapped');
      // Reset the recovery flag to force a redirect to the active trip screen
      hasRedirectedRef.current = false;
    });
    return () => subscription?.remove();
  }, []);

  /* ================= NAVIGATION LOGIC ================= */

  // Determine initial route based on authentication, active trip, onboarding progress, and last saved screen
  let initialRoute = Auth_Nav;
  let restoredStackToApply: RestoredRouteItem[] | null = null;

  if (isAuthenticated) {
    const isActiveUser = isOnboardingCompleted(user);

    if (__DEV__) {
      console.log('[RootNav] onboarding_status:', onboardingStatus, '| isActive:', isActiveUser);
    }

    // 🛡️ 0. ACCOUNT STATUS GUARD (HIGHEST PRIORITY)
    // If account is blocked or suspended, stay on Blocked screen
    if (user?.status === 'blocked' || user?.status === 'suspended') {
        initialRoute = Blocked_Nav;
    } 
    // 🛡️ 1. TRIP RECOVERY
    else if (currentRide) {
      const rawStatus = (currentRide.trip_status || (currentRide as any).status || '').toUpperCase();
      const isScheduled = (currentRide as any)?.booking_type === 'SCHEDULED' || (currentRide as any)?.is_scheduled;

      if (
        (['ARRIVING', 'ARRIVED'].includes(rawStatus)) || 
        (rawStatus === 'ACCEPTED' && !isScheduled)
      ) {
        initialRoute = PickupMapScreen_Nav;
      } else if (rawStatus === 'VERIFICATION_PENDING') {
        initialRoute = 'VehicleVerificationScreen';
      } else if (['LIVE', 'STARTED', 'ON_TRIP'].includes(rawStatus)) {
        const isRoundTrip = (currentRide as any)?.ride_type === 'ROUND_TRIP' || (currentRide as any)?.ride_type === 'OUTSTATION_ROUND_TRIP';
        const hasFinishedFirstLeg = !!((currentRide as any)?.actual_drop_time || (currentRide as any)?.wait_started_at || (currentRide as any)?.waiting_started_at || (currentRide as any)?.return_started_at);
        if (isRoundTrip && hasFinishedFirstLeg) {
          initialRoute = ReturnTripMapScreen_Nav;
        } else {
          initialRoute = DropMapScreen_Nav;
        }
      } else if (rawStatus === 'WAITING' || rawStatus === 'DAY_HALT') {
        initialRoute = WaitingScreen_Nav;
      } else if (rawStatus === 'RETURN_STARTED') {
        initialRoute = ReturnTripMapScreen_Nav;
      } else if (rawStatus === 'DESTINATION_REACHED' || rawStatus === 'RETURN_REACHED') {
        initialRoute = 'PaymentCollectionScreen';
      }
      
      // If a route was determined by recovery, we can skip standard onboarding checks
      if (initialRoute !== Auth_Nav) {
        if (__DEV__) { console.log('[RootNav] 🚖 Trip Recovery Active | Status:', rawStatus, '| Target:', initialRoute); }
      } else {
        // Trip exists but status didn't match any recovery condition
        if (__DEV__) { console.warn('[RootNav] ⚠️ Trip exists but no recovery route matched | Status:', rawStatus, '| isScheduled:', isScheduled, '| trip_id:', currentRide.trip_id || (currentRide as any)?.id); }
      }
    }

    // 🛡️ 2. STANDARD ONBOARDING, LAST-SCREEN RESTORE & DASHBOARD FLOW
    // Only proceed if Trip Recovery didn't already set a destination
    if (initialRoute === Auth_Nav) {
      const routes = getRestoredRoutes(user, savedRoute, {
        hasPendingDrivingTestCompletion,
      });
      // Mount safely on base screen first so child screens never render without route.params before stack reset
      initialRoute = routes[0]?.name || Dashboard_Nav;
      if (routes.length > 1 || routes[0]?.params) {
        restoredStackToApply = routes;
      }
    }

    if (__DEV__) { 
      console.log('[RootNav] Bootstrap Complete | route:', initialRoute, '| stackDepth:', restoredStackToApply?.length || 1);
    }
  }

  // Hydrate full back-stack or route params when reopening onto a nested sub-screen (e.g. RechargePlanScreen, DeviceCompatibilityCheckScreen, DocumentUploadScreen)
  useEffect(() => {
    if (!isAuthenticated) {
      hasRestoredStackRef.current = false;
      return;
    }
    if (isBootstrapping || !restoredStackToApply || hasRestoredStackRef.current) {
      return;
    }

    let attempts = 0;
    const maxAttempts = 8;
    const applyStack = () => {
      attempts++;
      if (!navigationRef.isReady()) {
        if (attempts < maxAttempts) {
          setTimeout(applyStack, 150);
        }
        return;
      }
      hasRestoredStackRef.current = true;
      navigationRef.reset({
        index: restoredStackToApply!.length - 1,
        routes: restoredStackToApply as any,
      });
    };

    const timer = setTimeout(applyStack, 0);
    return () => clearTimeout(timer);
  }, [isBootstrapping, isAuthenticated, restoredStackToApply]);

  if (isBootstrapping) {
    if (__DEV__) { console.log('[RootNav] Waiting for bootstrap (Auth + Profile + ActiveTrip)...'); }
    return <AnimationWithImperativeApi />;
  }

  return (
    <Stack.Navigator
      key={isAuthenticated ? 'authenticated' : 'unauthenticated'}
      initialRouteName={initialRoute}
      screenOptions={{ headerShown: false }}
    >
      {/* -------- AUTH -------- */}
      {!isAuthenticated ? (
        <Stack.Screen name={Auth_Nav} component={AuthNavigation} />
      ) : (
        <>
          {/* -------- SIGNUP FLOW (POST-AUTH) -------- */}
          <Stack.Screen name={PersonalDetails_Nav} component={PersonalDetails} />
          <Stack.Screen name={AddressDetails_Nav} component={AddressDetails} />
          {/* -------- ONBOARDING -------- */}
          <Stack.Screen name={Onboarding_Nav} component={Onboarding} />
          <Stack.Screen name={OnboardingSos_Nav} component={OnboardingSosScreen} />

          {/* -------- DOCUMENTS -------- */}
          <Stack.Screen name={DocumentScreen_Nav} component={DocumentScreen} />
          <Stack.Screen name={DocumentUploadScreen_Nav} component={DocumentUploadScreen} />
          <Stack.Screen name={SmartSelfieScreen_Nav} component={SmartSelfieScreen} options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name={VerificationSuccessScreen_Nav} component={VerificationSuccessScreen} options={{ headerShown: false }} />
          <Stack.Screen name={VideoKYCWaiting_Nav} component={VideoKYCWaitingScreen} options={{ headerShown: false }} />
          <Stack.Screen name={VideoKYCCall_Nav} component={VideoKYCCallScreen} options={{ headerShown: false, gestureEnabled: false }} />

          {/* -------- GUIDED VIDEO DRIVING TEST -------- */}
          <Stack.Screen name={DrivingTestIntro_Nav} component={DrivingTestIntroScreen} options={{ headerShown: false }} />
          <Stack.Screen name={DeviceCompatibilityCheck_Nav} component={DeviceCompatibilityCheckScreen} options={{ headerShown: false }} />
          <Stack.Screen name={NearbyGroundSelection_Nav} component={NearbyGroundSelectionScreen} options={{ headerShown: false }} />
          <Stack.Screen name={MountCalibration_Nav} component={MountCalibrationScreen} options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name={LiveDrivingTest_Nav} component={LiveDrivingTestScreen} options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name={DrivingTestCompletion_Nav} component={DrivingTestCompletionScreen} options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name={DrivingTestResult_Nav} component={DrivingTestResultScreen} options={{ headerShown: false }} />
          <Stack.Screen name={OnboardingFinalStatus_Nav} component={OnboardingFinalStatusScreen} options={{ headerShown: false }} />

          {/* -------- DASHBOARD -------- */}
          <Stack.Screen name={Dashboard_Nav} component={DriverTabs} />

          {/* -------- REQUEST -------- */}
          <Stack.Screen name={ScheduledRides_Nav} component={ScheduledRidesScreen} />
          <Stack.Screen name={ScheduledRideDetails_Nav} component={ScheduledRideDetailsScreen} />

          {/* -------- PROFILE -------- */}
          <Stack.Screen name={ProfileDetails_Nav} component={ProfileDetailsScreen} />
          <Stack.Screen name={DriverPerformance_Nav} component={DriverPerformanceScreen} />

          <Stack.Screen name="EarningsScreen" component={EarningsScreen} />
          <Stack.Screen name="EarningsTransactionsScreen" component={EarningsTransactionsScreen} />
          <Stack.Screen name="RideActivityScreen" component={RideActivityScreen} />
          <Stack.Screen name="RideDetailScreen" component={RideDetailScreen} />
          <Stack.Screen name={ProfileDocuments_Nav} component={ProfileDocumentsScreen} />
          <Stack.Screen name={SosContacts_Nav} component={SosContactsScreen} />
          <Stack.Screen name="ProfileSettingsScreen" component={ProfileSettingsScreen} />
          <Stack.Screen name={HelpCenter_Nav} component={HelpCenterScreen} />
          <Stack.Screen name={FAQScreen_Nav} component={FAQScreen} />
          <Stack.Screen name={ContactSupport_Nav} component={ContactSupportScreen} />
          <Stack.Screen name={AboutApp_Nav} component={AboutAppScreen} />
          <Stack.Screen name={EmergencySupport_Nav} component={EmergencySupportScreen} />
          <Stack.Screen name={LegalAgreements_Nav} component={LegalAgreementsScreen} />
          <Stack.Screen name="RechargePlanScreen" component={RechargePlanScreen} />
          <Stack.Screen name="RideWalletScreen" component={RideWalletScreen} />
          <Stack.Screen name="RechargeSuccessScreen" component={RechargeSuccessScreen} options={{ gestureEnabled: false }} />
          <Stack.Screen name="WalletScreen" component={WalletScreen} />
          <Stack.Screen name="AddMoneyScreen" component={AddMoneyScreen} />
          <Stack.Screen name="TransactionHistoryScreen" component={TransactionHistoryScreen} />
          <Stack.Screen name="TransactionDetailScreen" component={TransactionDetailScreen} />
          <Stack.Screen name="WalletPinSetupScreen" component={WalletPinSetupScreen} />
          <Stack.Screen name="WalletSuccessScreen" component={WalletSuccessScreen} options={{ gestureEnabled: false }} />
          <Stack.Screen name="PaymentFailedScreen" component={PaymentFailedScreen} options={{ gestureEnabled: false }} />
          <Stack.Screen name={ReferEarn_Nav} component={ReferEarnScreen} />

          {/* -------- TRIP FLOW -------- */}
          <Stack.Screen name={PickupMapScreen_Nav} component={PickupMapScreen} />
          <Stack.Screen name={PickupOTPScreen_Nav} component={PickupOTPScreen} />
          <Stack.Screen name="VehicleVerificationScreen" component={VehicleVerificationScreen} />
          <Stack.Screen name={DropMapScreen_Nav} component={DropMapScreen} />
          <Stack.Screen name={WaitingScreen_Nav} component={WaitingScreen} />
          <Stack.Screen name={ReturnTripMapScreen_Nav} component={ReturnTripMapScreen} />
          <Stack.Screen name="PaymentCollectionScreen" component={PaymentCollectionScreen} />
          <Stack.Screen name="NavigationScreen" component={NavigationScreen} />
          <Stack.Screen name={ChatScreen_Nav} component={ChatScreen} />
          <Stack.Screen name={ChatbotScreen_Nav} component={ChatbotScreen} />
          <Stack.Screen name={ChatHistoryScreen_Nav} component={ChatHistoryScreen} />
          <Stack.Screen name={TicketChatScreen_Nav} component={TicketChatScreen} />

          {/* -------- ACCOUNT STATUS -------- */}
          <Stack.Screen name={Blocked_Nav} component={BlockedScreen} options={{ gestureEnabled: false }} />
        </>
      )}
    </Stack.Navigator>
  );
};

export default RootNavigation;
