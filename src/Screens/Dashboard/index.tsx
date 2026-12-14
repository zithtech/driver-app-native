import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  Alert,
  Modal,
  AppState,
  AppStateStatus,
  TouchableOpacity,
  Animated as RNAnimated,
  ActivityIndicator,
  Linking,
  Platform,
  DeviceEventEmitter,
  ToastAndroid,
} from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { calculateAverageRating } from '../../utils/ratingUtils';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, NavigationProp, useFocusEffect, useIsFocused, useRoute } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import SoundPlayer from 'react-native-sound-player';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import { useSelector, useDispatch } from 'react-redux';
import { hS as s, vS as vs, mS as ms } from '../../lib/scale';
import { Text } from '../../Components';
import { RootState } from '../../redux/store';
import { setOnlineStatus, setDriverStatus, setUser } from '../../redux/userSlice';
import { useAppTheme } from '../../context/ThemeContext';
import { useRideFeed, RideItem } from '../../hooks/useRideFeed';
import { useDashboardMap } from '../../hooks/useDashboardMap';
import { useLocationTracker } from '../../hooks/useLocationTracker';
import {
  useGetEarningsSummaryQuery as useGetDriverEarningsSummaryQuery,
  useGetRideWalletSummaryQuery,
  useGetEarningsTransactionsQuery,
  useGetRideWalletTransactionsQuery,
  useGetWalletTransactionsQuery,
  useGetRideActivityQuery,
  useGetDriverPerformanceQuery,
  useGoOnlineMutation,
  useGoOfflineMutation,
  useAcceptTripMutation,
  useArrivingTripMutation,
  useGetTodayOverviewQuery,
  useGetIncomingTripsQuery,
  useUpdateDriverMutation,
  useSaveFcmTokenMutation,
} from '../../service/driverApi';
import {
  normalizeWalletSummary,
  normalizeWalletTransactions,
  formatINR,
} from '../../utils/walletUtils';

import { getFCMToken } from '../../services/notificationService';

// ── DashComponents ──
import DashboardMap from './dashComponents/DashboardMap';
import DashboardProfileHeader from './dashComponents/DashboardProfileHeader';
import TodayOverview from './dashComponents/TodayOverview';
import QuickActions from './dashComponents/QuickActions';
import RechargeCard from './dashComponents/SubscriptionCard';
import SettingsModal from './dashComponents/SettingsModal';
import RideAlertCard from './dashComponents/RideAlertCard';
import CompactRideAlertCard from './dashComponents/CompactRideAlertCard';
import AssignedRideCard from './dashComponents/AssignedRideCard';
import { TripStatus } from '../../types/trip';
import DashboardSkeleton from './dashComponents/DashboardSkeleton';
import DashboardActionCards from './dashComponents/DashboardActionCards';
import RecentActivity from './dashComponents/RecentActivity';
import UpcomingAcceptedRide from './dashComponents/UpcomingAcceptedRide';
import ActiveRideBanner from './dashComponents/ActiveRideBanner';
import BatteryOptimizationModal from './dashComponents/BatteryOptimizationModal';
import VerificationSuccessModal from './dashComponents/VerificationSuccessModal';
import ConfirmationModal from '../../Components/ConfirmationModal';
import { parseOnlineTimeToSeconds, formatOnlineTime } from '../../utils/timeUtils';
import socketService from '../../service/socketService';
import RatingReceivedModal from '../../Components/RatingReceivedModal';
import AppStatusBar from '../../Components/AppStatusBar';
import { setLastTripRating, setCurrentRide } from '../../redux/rideSlice';
import axiosInstance from '../../api/axiosInstance';
import { FloatingOverlayService } from '../../service/floatingOverlayService';
import { getOnboardingStageRoute, isOnboardingCompleted } from '../../utils/onboardingNavigation';
// Use RideItem from the hook
// Use RideItem from the hook, but for now we keep the local type for compatibility if needed.
// Actually, let's just use it implicitly.

// ── Constants ──



const DriverDashboard = () => {
  const navigation = useNavigation<NavigationProp<any>>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { t } = useTranslation();
  const { theme, isDark } = useAppTheme();
  const user = useSelector((state: RootState) => state.userSlice?.user);
  const currentRide = useSelector((state: RootState) => state.ride?.currentRide);
  const myAcceptedRideId = useSelector((state: RootState) => state.ride?.myAcceptedRideId);
  const isOnline = !!user?.isOnline;
  const dispatch = useDispatch();

  // ── VERIFICATION GUARD ──
  // Redirect unapproved drivers back to their exact onboarding stage screen
  useEffect(() => {
    if (user && !isOnboardingCompleted(user)) {
      const targetScreen = getOnboardingStageRoute(user);
      if (targetScreen !== 'DashboardScreen') {
        navigation.reset({
          index: 0,
          routes: [{ name: targetScreen }],
        });
      }
    }
  }, [user, navigation]);

  const [goOnline] = useGoOnlineMutation();
  const [goOffline] = useGoOfflineMutation();
  const [acceptTripApi] = useAcceptTripMutation();
  const [arrivingTrip] = useArrivingTripMutation();
  const [updateDriver] = useUpdateDriverMutation();
  const [saveFcmToken] = useSaveFcmTokenMutation();

  // ── BACKEND DATA ──
  const getLocalDateString = (d: Date = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const todayStr = getLocalDateString(new Date());
  const { data: earningsResult, isLoading: isEarningsLoading, refetch: refetchEarnings } = useGetDriverEarningsSummaryQuery(
    { driverId: user?.driverId || '', from: todayStr, to: todayStr },
    { skip: !user?.driverId }
  );
  const earningsSummary = earningsResult;

  const { data: walletSummaryResult, isLoading: isWalletLoading, refetch: refetchWallet } = useGetRideWalletSummaryQuery(user?.driverId || '', { skip: !user?.driverId });
  const walletSummary = useMemo(() => normalizeWalletSummary(walletSummaryResult), [walletSummaryResult]);

  const { data: rideWalletTransactionsData, refetch: refetchRideWalletTrans } = useGetRideWalletTransactionsQuery(
    { limit: 5 },
    { skip: !user?.driverId }
  );

  const { data: walletTransactionsData, refetch: refetchWalletTrans } = useGetWalletTransactionsQuery(
    { driverId: user?.driverId || '', limit: 5 },
    { skip: !user?.driverId }
  );

  const { data: recentActivityData, isFetching: isActivityFetching, refetch: refetchRecentActivity } = useGetRideActivityQuery(
    { driverId: user?.driverId || '', limit: 5, from: todayStr, to: todayStr },
    { skip: !user?.driverId }
  );

  const { data: todayRidesResult, refetch: refetchTodayRides } = useGetRideActivityQuery(
    { driverId: user?.driverId || '', from: todayStr, to: todayStr },
    { skip: !user?.driverId }
  );

  const { data: todayPerformanceResult, refetch: refetchPerformance } = useGetDriverPerformanceQuery(
    { driverId: user?.driverId || '', period: 'today' },
    { skip: !user?.driverId }
  );

  const { data: todayOverviewResult, refetch: refetchTodayOverview } = useGetTodayOverviewQuery(user?.driverId || '', { skip: !user?.driverId });
  const todayOverview = todayOverviewResult?.data;

  useFocusEffect(
    useCallback(() => {
      if (user?.driverId) {
        refetchEarnings();
        refetchWallet();
        refetchRideWalletTrans();
        refetchWalletTrans();
        refetchRecentActivity();
        refetchTodayRides();
        refetchPerformance();
        refetchTodayOverview();
      }
    }, [user?.driverId, refetchEarnings, refetchWallet, refetchRideWalletTrans, refetchWalletTrans, refetchRecentActivity, refetchTodayRides, refetchPerformance, refetchTodayOverview])
  );

  // 📈 All-time Ride Activity for Rating Calculation
  const { data: allHistoryResult } = useGetRideActivityQuery(
    { driverId: user?.driverId || '', limit: 1000 },
    { skip: !user?.driverId }
  );

  // 🕒 Scheduled Rides for Countdown Widget
  const { data: scheduledTripsResult, refetch: refetchScheduled } = useGetIncomingTripsQuery('SCHEDULED', {
    pollingInterval: 30000,
  });

  const extractArray = useCallback((result: any) => {
    if (!result) return [];
    if (Array.isArray(result)) return result;
    if (result.data && Array.isArray(result.data)) return result.data;
    if (result.trips && Array.isArray(result.trips)) return result.trips;
    return [];
  }, []);

  const nextScheduledRide = useMemo(() => {
    const trips = extractArray(scheduledTripsResult);
    if (!trips.length) return null;

    const myAcceptedRides = trips.filter((t: any) => {
      const status = (t.trip_status || t.status || '').toString().toUpperCase();
      return (t.trip_id === myAcceptedRideId || t.id === myAcceptedRideId) &&
        (status === 'ACCEPTED' || status === 'ARRIVING');
    });

    if (!myAcceptedRides.length) return null;

    // Map and Sort to find the soonest one
    const mapped = myAcceptedRides.map((tripData: any) => {
      const timeVal = tripData.scheduled_start_time || tripData.startTime || new Date().toISOString();
      return {
        ...tripData,
        trip_id: tripData.trip_id || tripData.id,
        scheduled_start_time: timeVal,
        startTime: new Date(timeVal).getTime(),
        customer: {
          name: tripData.user_details?.full_name || tripData.user_details?.first_name || tripData.passenger_details?.name || tripData.passenger_name || tripData.customer?.name || 'Customer',
          ratingGiven: tripData.user_rating || tripData.trip_rating || undefined,
          comment: tripData.feedback || tripData.comment || tripData.user_feedback || '',
        },
      };
    });

    mapped.sort((a: any, b: any) => a.startTime - b.startTime);
    return mapped[0];
  }, [scheduledTripsResult]);



  const todayRides = extractArray(todayRidesResult?.data);
  const computedEarnings = todayOverview?.totalEarnings !== undefined ? todayOverview.totalEarnings : todayRides.reduce((sum: number, ride: any) => {
    const amt = typeof ride.amount === 'string' ? parseFloat(ride.amount) : (ride.amount || 0);
    const rating = ride.driver_rating || ride.user_rating || ride.trip_rating ? parseFloat(ride.driver_rating || ride.user_rating || ride.trip_rating) : undefined;
    return sum + amt;
  }, 0);
  const computedCancellations = todayOverview?.cancellations !== undefined ? todayOverview.cancellations : todayRides.filter((ride: any) => ride.status === 'Cancelled' || ride.trip_status === 'CANCELLED').length;
  const computedCompletedRides = todayOverview?.tripsCompleted !== undefined ? todayOverview.tripsCompleted : todayRides.filter((ride: any) => ride.status === 'Completed' || ride.trip_status === 'COMPLETED').length;

  // Format online time from performance (assume it's in hours for now, as seen in performance screen)
  const onlineHoursFromBackend = todayOverview?.onlineMinutes !== undefined ? todayOverview.onlineMinutes / 60 : (todayPerformanceResult?.data?.onlineHours || 0);
  const onlineSecondsFromBackend = todayOverview?.onlineMinutes !== undefined ? todayOverview.onlineMinutes * 60 : Math.floor(onlineHoursFromBackend * 3600);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showBatteryModal, setShowBatteryModal] = useState(false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [acceptedRide, setAcceptedRide] = useState<RideItem | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    if (route.params?.showVerificationSuccess) {
      setShowVerificationModal(true);
      navigation.setParams({ showVerificationSuccess: undefined });
    }
  }, [route.params?.showVerificationSuccess, navigation]);

  const { rideQueue, acceptRide, rejectRide } = useRideFeed({
    isOnline,
    showConfirmModal,
    acceptedRide,
  });

  const { userLocation, currentAddress, locationError } = useDashboardMap({ isOnline });


  const [onlineSeconds, setOnlineSeconds] = useState(0);
  const [isBaseTimeLoaded, setIsBaseTimeLoaded] = useState(false);
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const lastTripRating = useSelector((state: RootState) => state.ride.lastTripRating);


  // ── Alert Modal State ──
  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const [alertModalConfig, setAlertModalConfig] = useState({
    title: '',
    message: '',
    icon: 'information-circle-outline',
    isDestructive: false,
    singleButton: true,
    confirmText: undefined as string | undefined,
    cancelText: undefined as string | undefined,
    onConfirm: () => setAlertModalVisible(false),
    onCancel: () => setAlertModalVisible(false),
  });

  const showAlert = useCallback((title: string, message: string, options?: {
    icon?: string,
    isDestructive?: boolean,
    singleButton?: boolean,
    confirmText?: string,
    cancelText?: string,
    onConfirm?: () => void,
    onCancel?: () => void
  }) => {
    setAlertModalConfig({
      title,
      message,
      icon: options?.icon || 'information-circle-outline',
      isDestructive: options?.isDestructive || false,
      singleButton: options?.singleButton !== undefined ? options.singleButton : true,
      confirmText: options?.confirmText,
      cancelText: options?.cancelText,
      onConfirm: options?.onConfirm || (() => setAlertModalVisible(false)),
      onCancel: options?.onCancel || (() => setAlertModalVisible(false)),
    });
    setAlertModalVisible(true);
  }, []);

  const handleToggleOnlineStatus = useCallback(async () => {
    let currentDriverId = user?.driverId;

    if (!currentDriverId) {
      try {
        const { storage: storageUtil } = require('../../service/utils/storage');
        const storedId = await storageUtil.getDriverId();
        if (storedId) {
          dispatch(setUser({ driverId: storedId }));
          currentDriverId = storedId;
        }
      } catch (e) {
        console.error('[Dashboard] Storage recovery failed:', e);
      }

      if (!currentDriverId) {
        showAlert(
          'Profile Not Ready',
          'Your driver profile is still loading. Please wait a moment and try again.',
          { icon: 'time-outline' }
        );
        return;
      }
    }

    if (!isOnline) {
      if (walletSummary.available_balance < walletSummary.min_required_balance) {
        showAlert(
          t('insufficient_wallet_balance_title', 'Insufficient Ride Balance'),
          t(
            'insufficient_wallet_balance_msg',
            `Your available ride balance (${formatINR(walletSummary.available_balance)}) is insufficient to go online. Recharge now to get 10x ride value.`
          ),
          {
            icon: 'wallet-outline',
            singleButton: false,
            confirmText: t('recharge_now', 'Recharge Now'),
            cancelText: t('cancel', 'Cancel'),
            onConfirm: () => {
              setAlertModalVisible(false);
              navigation.navigate('RechargePlanScreen');
            },
          }
        );
        return;
      }

      const proceedToOnline = async () => {
        if (Platform.OS === 'android') {
          const hasOverlay = await FloatingOverlayService.checkPermission();
          if (!hasOverlay) {
             showAlert(
               'Permission Required',
               'Floating Quick Access requires permission to display over other apps.',
               {
                 icon: 'layers-outline',
                 singleButton: false,
                 confirmText: 'Enable',
                 onConfirm: () => {
                   setAlertModalVisible(false);
                   FloatingOverlayService.requestPermission();
                 }
               }
             );
          }
        }
        try {
          const res = await goOnline(currentDriverId).unwrap();
          
          // Phase 1: Register FCM Token when going online
          try {
            const token = await getFCMToken();
            if (token) {
              await saveFcmToken({ driverId: currentDriverId, fcmToken: token }).unwrap();
            }
          } catch (tokenErr) {
            console.log('Error saving FCM token on go online:', tokenErr);
          }

          dispatch(setOnlineStatus(true));
          try {
            ReactNativeHapticFeedback.trigger('impactLight');
            SoundPlayer.playSoundFile('goonline', 'mp3');
          } catch (e) {
            console.log('Error playing sound/haptics:', e);
          }
          if (Platform.OS === 'android') {
            ToastAndroid.show('You are online', ToastAndroid.SHORT);
          }
          if (res?.upcomingRide) {
            showAlert('Upcoming Ride', `You have a scheduled ride starting soon at ${res.upcomingRide.pickup_address}`, { icon: 'calendar-outline' });
          }
        } catch (e: any) {
          const msg = e?.data?.message || 'Failed to go online';
          if (msg.toLowerCase().includes('balance') || msg.toLowerCase().includes('wallet') || msg.toLowerCase().includes('recharge')) {
            showAlert(
              t('insufficient_wallet_balance_title', 'Insufficient Ride Balance'),
              msg,
              {
                icon: 'wallet-outline',
                singleButton: false,
                confirmText: t('recharge_now', 'Recharge Now'),
                cancelText: t('cancel', 'Cancel'),
                onConfirm: () => {
                  setAlertModalVisible(false);
                  navigation.navigate('RechargePlanScreen');
                },
              }
            );
          } else {
            showAlert('Error', msg, { icon: 'alert-circle-outline', isDestructive: true });
          }
        }
      };

      if (Platform.OS === 'android') {
        try {
          const notifee = (await import('@notifee/react-native')).default;
          const isOptimized = await notifee.isBatteryOptimizationEnabled();
          if (isOptimized) {
            setShowBatteryModal(true);
          } else {
            proceedToOnline();
          }
        } catch (error) {
          console.log('Error checking battery optimization:', error);
          proceedToOnline();
        }
      } else {
        proceedToOnline();
      }
    } else {
      const isActiveTrip = currentRide && (
        currentRide.booking_type === 'LIVE' ||
        ['ARRIVING', 'ARRIVED', 'LIVE', 'ON_TRIP', 'DESTINATION_REACHED'].includes(currentRide.trip_status)
      );

      if (isActiveTrip) {
        showAlert(
          t('cannot_go_offline') || 'Cannot Go Offline',
          t('complete_current_trip') || 'Please complete your current trip before going offline.',
          { icon: 'hand-left-outline', isDestructive: true }
        );
        return;
      }

      try {
        await goOffline(currentDriverId).unwrap();
        dispatch(setOnlineStatus(false));
        try {
          ReactNativeHapticFeedback.trigger('impactHeavy');
          SoundPlayer.playSoundFile('gooffline', 'mp3');
        } catch (e) {
          console.log('Error playing sound/haptics:', e);
        }
        if (Platform.OS === 'android') {
          ToastAndroid.show('You are offline', ToastAndroid.SHORT);
        }
      } catch (e: any) {
        console.error('[Dashboard] Go Offline Error:', e);
        const errorMessage = e?.data?.message || e?.message || (typeof e?.data === 'string' ? e.data : null) || t('failed_to_go_offline') || 'Failed to go offline';
        showAlert(t('error') || 'Error', errorMessage, { icon: 'alert-circle-outline', isDestructive: true });
      }
    }
  }, [user?.driverId, isOnline, walletSummary.available_balance, walletSummary.min_required_balance, currentRide, dispatch, goOnline, goOffline, showAlert, navigation, saveFcmToken, t]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('executeOfflineToggle', () => {
      handleToggleOnlineStatus();
    });
    return () => subscription.remove();
  }, [handleToggleOnlineStatus]);

  // 📍 Battery-optimized location tracking
  const { locationDisabled, openLocationSettings } = useLocationTracker({
    driverId: user?.driverId,
    isTracking: isOnline || user?.driverStatus === 'ON_TRIP',
    mode: user?.driverStatus === 'ON_TRIP' ? 'moving' : 'idle',
    onLocationError: useCallback((errorMsg: string) => {
      showAlert(
        t('location_required') || 'Location Required',
        errorMsg,
        {
          icon: 'location-outline',
          isDestructive: true,
          singleButton: false,
          onConfirm: () => {
            if (Platform.OS === 'android') {
              Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => Linking.openSettings());
            } else {
              Linking.openURL('app-settings:');
            }
            setAlertModalVisible(false);
          },
        },
      );
    }, [showAlert, t]),
    onLocationRecovered: useCallback(() => {
      showAlert(
        t('location_restored') || 'Location Restored',
        t('location_restored_msg') || 'GPS signal recovered. Your location is being shared again.',
        { icon: 'checkmark-circle-outline', singleButton: true },
      );
    }, [showAlert, t]),
  });



  const onlineStartTime = useRef<number | null>(null);
  const accumulatedOnlineSeconds = useRef<number>(0);
  const timerPulseAnim = useRef(new RNAnimated.Value(1)).current;

  useEffect(() => {
    if (earningsSummary?.data?.totalTrips !== undefined) {
      if (!isOnline) {
      } else if (!isBaseTimeLoaded) {
        setIsBaseTimeLoaded(true);
      }
    }
  }, [earningsSummary, isOnline, isBaseTimeLoaded]);

  useEffect(() => {
    if (!isOnline) {
      if (onlineStartTime.current) {
        const elapsed = Math.floor((Date.now() - onlineStartTime.current) / 1000);
        accumulatedOnlineSeconds.current += elapsed;
        setOnlineSeconds(accumulatedOnlineSeconds.current);
      }
      onlineStartTime.current = null;
      setIsBaseTimeLoaded(false);
      return;
    }

    if (!onlineStartTime.current) {
      onlineStartTime.current = Date.now();
    }

    const interval = setInterval(() => {
      if (onlineStartTime.current) {
        const elapsed = Math.floor((Date.now() - onlineStartTime.current) / 1000);
        setOnlineSeconds(accumulatedOnlineSeconds.current + elapsed);
      }
    }, 1000);

    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        onlineStartTime.current = Date.now();
      } else if (nextAppState === 'background' || nextAppState === 'inactive') {
        if (onlineStartTime.current) {
          const elapsed = Math.floor((Date.now() - onlineStartTime.current) / 1000);
          accumulatedOnlineSeconds.current += elapsed;
          onlineStartTime.current = null;
        }
      }
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [isOnline]);

  // ── Rating Calculation & Update ──
  // The rating is now calculated and managed entirely on the backend based on driver_rating.
  // We no longer push client-side calculations to the server.

  useEffect(() => {
    if (!isOnline || !user?.driverId) return;

    const handleRating = (tripData: any) => {
      dispatch(setLastTripRating({
        rating: tripData.driver_rating || tripData.user_rating || tripData.trip_rating,
        feedback: tripData.feedback || tripData.comment || tripData.user_feedback || ''
      }));
      setRatingModalVisible(true);
    };

    socketService.onTripRated(handleRating);
    return () => socketService.offTripRated();
  }, [isOnline, user?.driverId, dispatch]);

  useEffect(() => {
    if (!isOnline) { return; }
    RNAnimated.loop(
      RNAnimated.sequence([
        RNAnimated.timing(timerPulseAnim, { toValue: 1.05, duration: 500, useNativeDriver: true }),
        RNAnimated.timing(timerPulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])
    ).start();
    return () => timerPulseAnim.stopAnimation();
  }, [isOnline, timerPulseAnim]);

  useEffect(() => {
    if (earningsSummary || walletSummaryResult || recentActivityData || rideWalletTransactionsData || walletTransactionsData) {
      setLoading(false);
    }
  }, [earningsSummary, walletSummaryResult, recentActivityData, rideWalletTransactionsData, walletTransactionsData]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(false);
    }, 5000);

    const allLoaded =
      (!user?.driverId || (!isWalletLoading && !isEarningsLoading && !isActivityFetching));

    if (allLoaded) {
      setLoading(false);
    }

    return () => clearTimeout(timer);
  }, [isWalletLoading, isEarningsLoading, isActivityFetching, user?.driverId]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refetchEarnings(),
      refetchWallet(),
      refetchRideWalletTrans(),
      refetchWalletTrans(),
      refetchRecentActivity(),
      refetchTodayRides(),
      refetchPerformance(),
      refetchTodayOverview(),
      refetchScheduled(),
    ]);
    setRefreshing(false);
  }, [refetchEarnings, refetchWallet, refetchRideWalletTrans, refetchWalletTrans, refetchRecentActivity, refetchTodayRides, refetchPerformance, refetchTodayOverview, refetchScheduled]);

  const displayRating = useMemo(() => {
    if (allHistoryResult?.data) {
      const rides = extractArray(allHistoryResult.data);
      const newRating = calculateAverageRating(rides);
      if (newRating !== null) return newRating;
    }
    return user?.rating || 0;
  }, [allHistoryResult?.data, user?.rating, extractArray]);

  const displayTotalTrips = useMemo(() => {
    if (allHistoryResult?.data) {
      const rides = extractArray(allHistoryResult.data);
      const completedRides = rides.filter((ride: any) =>
        ride.status?.toUpperCase() === 'COMPLETED' ||
        ride.trip_status?.toUpperCase() === 'COMPLETED'
      );
      if (completedRides.length > 0) return completedRides.length;
    }
    return user?.total_trips || 0;
  }, [allHistoryResult?.data, user?.total_trips, extractArray]);

  const combinedActivity = useMemo(() => {
    let combined: any[] = [];

    if (recentActivityData?.data && Array.isArray(recentActivityData.data)) {
      combined = [...combined, ...recentActivityData.data.map((t: any) => ({
        id: `ride-${t.trip_id || t.id}`,
        type: 'ride',
        trip_code: t.trip_code || t.booking_code,
        route: t.pickup_address && t.drop_address ? `${t.pickup_address} → ${t.drop_address}` : (t.pickup && t.drop ? `${t.pickup} → ${t.drop}` : t.title || 'Unknown Route'),
        timestamp: t.created_at || t.date || new Date().toISOString(),
        timeAgo: t.time || (t.date ? new Date(t.date).toLocaleDateString() : 'Recent'),
        amount: `₹${Math.abs(t.amount || t.total_fare || 0)}`,
        status: (t.trip_status || t.status || '').toLowerCase(),
      }))];
    }

    const normalizedRideWalletTx = normalizeWalletTransactions(rideWalletTransactionsData);
    if (normalizedRideWalletTx.length > 0) {
      combined = [...combined, ...normalizedRideWalletTx.map((tx) => ({
        id: `ride-wallet-${tx.id}`,
        type: tx.signed_amount >= 0 ? 'wallet_credit' : 'wallet_debit',
        title: tx.title,
        timestamp: tx.created_at,
        timeAgo: tx.created_at ? new Date(tx.created_at).toLocaleDateString() : 'Recent',
        amount: `${tx.signed_amount >= 0 ? '+' : '-'}${formatINR(tx.amount)}`,
        status: tx.status.toLowerCase(),
      }))];
    }

    if (walletTransactionsData?.data && Array.isArray(walletTransactionsData.data)) {
      combined = [...combined, ...walletTransactionsData.data.filter((t: any) => t.type === 'credit' || t.type === 'recharge').map((t: any) => ({
        id: `wallet-${t.id}`,
        type: 'wallet',
        title: t.description || 'Wallet Top-up',
        timestamp: t.created_at || new Date().toISOString(),
        timeAgo: t.created_at ? new Date(t.created_at).toLocaleDateString() : 'Recent',
        amount: `+₹${Math.abs(t.amount || 0)}`,
        status: t.status?.toLowerCase() || 'completed',
      }))];
    }

    combined.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return combined.slice(0, 5);
  }, [recentActivityData, rideWalletTransactionsData, walletTransactionsData]);

  const mapRouteCoordinates = [] as { latitude: number; longitude: number }[];

  const driverName = user?.full_name || t('driver');

  if (loading) { return <DashboardSkeleton />; }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]} edges={['top']}>
      {isFocused && <AppStatusBar />}
      <View style={{ zIndex: 100 }}>
        {/* ── FIXED HEADER ── */}
        <DashboardProfileHeader
          isOnline={isOnline}
          driverName={driverName}
          rating={displayRating}
          totalTrips={displayTotalTrips}
          profileImage={user?.profile_picture}
          onSettingsPress={() => setSettingsVisible(true)}
          onProfilePress={() => navigation.navigate('Profile')}
          walletBalance={walletSummary.available_balance}
        />
      </View>

      {/* ── FLOATING BANNERS CONTAINER ── */}
      <View style={{ position: 'absolute', top: vs(110) + insets.top, left: 0, right: 0, zIndex: 95, paddingHorizontal: s(16), gap: vs(10) }}>
        {/* ── LOCATION ERROR BANNER ── */}
        {locationError && isOnline && (
          <Animated.View
            entering={FadeInDown.duration(600)}
            style={[
              styles.errorBanner,
              { position: 'relative', marginHorizontal: 0, marginTop: 0, marginBottom: 0, elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12 },
              isDark && { backgroundColor: '#450a0a', borderLeftColor: '#ef4444' }
            ]}
          >
            <Ionicons name="warning" size={s(20)} color={isDark ? '#ef4444' : '#DC2626'} />
            <Text style={[styles.errorText, isDark && { color: '#fecaca' }]}>
              {locationError === 'User denied location permission'
                ? t('please_enable_location') || 'Please enable location access'
                : t('location_fetch_error') || 'Unable to fetch location. Please check your GPS.'}
            </Text>
          </Animated.View>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#3B82F6']} />
        }
      >

        {/* ── TODAY'S OVERVIEW ── */}
        <TodayOverview
          earnings={String(computedEarnings.toFixed(2))}
          rides={computedCompletedRides}
          displayTimeFormatted={formatOnlineTime(onlineSecondsFromBackend || onlineSeconds, { h: t('h'), m: t('m'), s: t('s') })}
          rating={displayRating > 0 ? (typeof displayRating === 'number' ? displayRating.toFixed(1) : displayRating) : '0.0'}
          earningsTrend={todayOverview?.earningsTrend}
          ridesTrend={todayOverview?.ridesTrend}
          onlineTrend={todayOverview?.onlineTrend}
          ratingTrend={todayOverview?.ratingTrend}
          timerPulseAnim={timerPulseAnim}
          onEarningsPress={() => navigation.navigate('EarningsScreen')}
          onRidesPress={() => navigation.navigate('RideActivityScreen')}
          onViewAllPress={() => navigation.navigate('EarningsScreen')}
        />

        {/* ── ACTIVE RIDE BANNER ── */}
        <ActiveRideBanner />

        {/* ── QUICK ACTIONS ── */}
        <QuickActions />

        {/* ── MAP ── */}
        <DashboardMap
          userLocation={userLocation}
          currentAddress={currentAddress}
          isOnline={isOnline}
          routeCoordinates={mapRouteCoordinates}
        />

        {/* ── UPCOMING ACCEPTED RIDE ── */}
        <UpcomingAcceptedRide
          trip={nextScheduledRide}
          onViewAllPress={() => navigation.navigate('ScheduledRides')}
          onNavigatePress={() => {
            showAlert(
              t('start_navigation', 'Start Navigation'),
              t('confirm_navigation_msg', 'Do you want to start navigating to the scheduled ride location?'),
              {
                singleButton: false,
                confirmText: t('continue', 'Continue'),
                onConfirm: () => {
                  setAlertModalVisible(false);
                  navigation.navigate('PickupMapScreen', { ride: nextScheduledRide });
                }
              }
            );
          }}
        />

        {/* ── ACTION CARDS ── */}
        <DashboardActionCards />

        {/* ── RIDE WALLET CARD ── */}
        <RechargeCard walletSummary={walletSummary} />

        {/* ── RECENT ACTIVITY ── */}
        <RecentActivity items={combinedActivity} />
      </ScrollView>

      {/* ── ALERTS / RECENT ── */}
      {
        rideQueue.length > 0 && (
          <View style={styles.rideOverlay}>
            <ScrollView
              style={{ width: '100%' }}
              contentContainerStyle={styles.rideScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {rideQueue.map((item, index) => {
                const onAccept = async () => {
                  try {
                    await acceptTripApi({ tripId: item.trip_id.toString(), driverId: user?.driverId || '' }).unwrap();
                    setAcceptedRide(item);
                    acceptRide(item.id);
                    dispatch(setDriverStatus(item.booking_type === 'SCHEDULED' ? 'HAS_UPCOMING_SCHEDULED' : 'ON_TRIP'));
                    refetchScheduled();
                    setShowConfirmModal(true);
                  } catch (e: any) {
                    const errMsg = e?.data?.message || 'Failed to accept trip.';
                    if (errMsg.toLowerCase().includes('balance') || errMsg.toLowerCase().includes('wallet') || errMsg.toLowerCase().includes('recharge')) {
                      showAlert(
                        t('insufficient_wallet_balance_title', 'Insufficient Ride Balance'),
                        errMsg,
                        {
                          icon: 'wallet-outline',
                          singleButton: false,
                          confirmText: t('recharge_now', 'Recharge Now'),
                          cancelText: t('cancel', 'Cancel'),
                          onConfirm: () => {
                            setAlertModalVisible(false);
                            navigation.navigate('RechargePlanScreen');
                          },
                        }
                      );
                    } else {
                      showAlert('Cannot Accept Ride', errMsg, { icon: 'close-circle-outline', isDestructive: true });
                    }
                  }
                };

                const isAssigned = item.trip_status?.toString().toUpperCase() === 'ASSIGNED' ||
                  item.trip_status?.toString().toUpperCase() === 'TRIP_ASSIGNED' ||
                  item.trip_status?.toString().toUpperCase() === 'ASSIGNED_RIDE';

                if (isAssigned) {
                  return (
                    <AssignedRideCard
                      key={item.id || `ride-${index}`}
                      item={item}
                      onAccept={onAccept}
                      onReject={() => rejectRide(item.id, true)}
                    />
                  );
                }

                const isMultiple = rideQueue.length > 1;
                const AlertCardComponent = isMultiple ? CompactRideAlertCard : RideAlertCard;

                return (
                  <AlertCardComponent
                    key={item.id || `ride-${index}`}
                    item={item}
                    isMultiple={isMultiple}
                    onAccept={onAccept}
                    onReject={(isManual: boolean) => rejectRide(item.id, isManual)}
                  />
                );
              })}
            </ScrollView>
          </View>
        )
      }
      {/* ── SETTINGS MODAL ── */}
      <SettingsModal visible={settingsVisible} onClose={() => setSettingsVisible(false)} />

      {/* ── VERIFICATION SUCCESS MODAL ── */}
      <VerificationSuccessModal
        visible={showVerificationModal}
        onClose={() => setShowVerificationModal(false)}
      />



      {/* ── ACCEPT RIDE CONFIRM MODAL (SCHEDULED RIDES) ── */}
      <Modal
        visible={showConfirmModal && acceptedRide?.booking_type === 'SCHEDULED'}
        transparent
        animationType="fade"
      >
        <View style={styles.confirmModalOverlay}>
          <Animated.View style={[styles.confirmModalBox, { transform: [{ scale: 1 }], backgroundColor: theme.colors.card }]}>
            <View style={styles.confirmIconRing}>
              <Ionicons name="calendar" size={ms(60)} color={theme.colors.primary} />
            </View>
            <Text style={[styles.confirmModalTitle, { color: theme.colors.text }]}>
              {t('ride_scheduled', 'Ride Scheduled!')}
            </Text>
            <Text style={[styles.confirmModalSub, isDark && { color: theme.colors.textMuted }]}>
              {t('scheduled_success_msg', 'You can find this ride in your upcoming list.')}
            </Text>

            <Pressable
              style={[styles.confirmModalBtn, { backgroundColor: theme.colors.primary }]}
              onPress={() => setShowConfirmModal(false)}
            >
              <Text style={styles.confirmModalBtnText}>
                {t('done', 'Done')}
              </Text>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>

      {/* ── LIVE RIDE NAVIGATE TO PICKUP BOTTOM SHEET ── */}
      <Modal
        visible={showConfirmModal && acceptedRide?.booking_type !== 'SCHEDULED'}
        transparent
        animationType="slide"
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowConfirmModal(false)}>
          <Pressable style={[styles.bottomSheet, { backgroundColor: isDark ? theme.colors.card : '#FFFFFF', paddingHorizontal: ms(24), paddingBottom: vs(32), paddingTop: vs(16), borderTopLeftRadius: ms(32), borderTopRightRadius: ms(32) }]} onPress={(e) => e.stopPropagation()}>
            <View style={[styles.dragHandle, { backgroundColor: isDark ? '#333' : '#E2E8F0', width: ms(48), marginBottom: vs(28) }]} />

            <View style={{
              width: ms(68),
              height: ms(68),
              borderRadius: ms(34),
              backgroundColor: isDark ? 'rgba(22, 163, 74, 0.15)' : '#DCFCE7',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: vs(24)
            }}>
              <Ionicons name="navigate-outline" size={ms(32)} color="#16A34A" style={{ marginLeft: ms(4), marginTop: ms(4) }} />
            </View>

            <Text style={[styles.sheetTitle, { color: theme.colors.text, fontSize: ms(24), fontWeight: '800', marginBottom: vs(12) }]}>
              {t('start_ride_confirmation', 'Start Heading to Pickup?')}
            </Text>
            <Text style={[styles.sheetSubtitle, { color: isDark ? theme.colors.textMuted : '#4B5563', textAlign: 'center', marginHorizontal: ms(16), fontSize: ms(15), lineHeight: vs(22), marginBottom: vs(36) }]}>
              {t('confirm_start_heading_pickup', 'Are you sure you want to start navigating to the passenger\'s location now?')}
            </Text>

            <View style={{ width: '100%', gap: vs(16) }}>
              <TouchableOpacity
                style={[styles.sheetConfirmBtn, { backgroundColor: theme.colors.primary, width: '100%', paddingVertical: vs(16), borderRadius: ms(16), opacity: isNavigating ? 0.7 : 1 }]}
                onPress={async () => {
                  if (!isOnline) {
                    showAlert(t('error'), t('go_online_start'), { icon: 'alert-circle-outline', isDestructive: true });
                    return;
                  }

                  try {
                    if (acceptedRide) {
                      setIsNavigating(true);
                      await arrivingTrip(acceptedRide.trip_id).unwrap();

                      const rideWithArrivingStatus = { ...acceptedRide, trip_status: 'ARRIVING', status: 'ARRIVING' };
                      dispatch(setCurrentRide(rideWithArrivingStatus as any));

                      setTimeout(() => {
                        setShowConfirmModal(false);
                        navigation.navigate('PickupMapScreen', { ride: rideWithArrivingStatus });
                        setIsNavigating(false);
                      }, 500);
                    }
                  } catch (error: any) {
                    console.error('Failed to transition to arriving status (Live):', error);
                    setIsNavigating(false);
                    setShowConfirmModal(false);
                    const errorMessage = error?.data?.message || error?.message || t('failed_to_start_pickup') || 'Failed to start pickup. Please try again.';
                    showAlert(t('error') || 'Error', errorMessage, { icon: 'alert-circle-outline', isDestructive: true });
                  }
                }}
                disabled={isNavigating}
                activeOpacity={0.8}
              >
                {isNavigating ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Text style={[styles.sheetConfirmBtnText, { fontSize: ms(16), fontWeight: '700', color: '#FFF' }]}>{t('confirm', 'Confirm')}</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={{ width: '100%', paddingVertical: vs(12), alignItems: 'center' }}
                onPress={() => setShowConfirmModal(false)}
                activeOpacity={0.6}
              >
                <Text style={{ color: isDark ? '#9CA3AF' : '#6B7280', fontSize: ms(15), fontWeight: '600' }}>{t('cancel', 'Cancel')}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmationModal
        isVisible={alertModalVisible}
        onClose={() => {
          setAlertModalVisible(false);
          if (alertModalConfig.onCancel) alertModalConfig.onCancel();
        }}
        onConfirm={alertModalConfig.onConfirm}
        title={alertModalConfig.title}
        message={alertModalConfig.message}
        icon={alertModalConfig.icon}
        isDestructive={alertModalConfig.isDestructive}
        singleButton={alertModalConfig.singleButton}
        confirmText={alertModalConfig.confirmText}
        cancelText={alertModalConfig.cancelText}
      />

      <RatingReceivedModal
        visible={ratingModalVisible}
        rating={lastTripRating?.rating || 0}
        feedback={lastTripRating?.feedback}
        onClose={() => {
          setRatingModalVisible(false);
          dispatch(setLastTripRating(null));
        }}
      />
      <BatteryOptimizationModal
        visible={showBatteryModal}
        onClose={() => setShowBatteryModal(false)}
        onFix={() => {
          setShowBatteryModal(false);
        }}
      />
    </SafeAreaView>
  );
};

export default DriverDashboard;

// ── STYLES ──
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6FA',
  },
  scrollContent: {
    paddingBottom: vs(120),
  },
  sectionTitle: {
    marginHorizontal: s(16),
    marginTop: vs(16),
    fontSize: ms(14),
    fontWeight: '700',
    color: '#111827',
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    marginHorizontal: s(16),
    marginTop: vs(16),
    marginBottom: vs(-4),
    padding: ms(12),
    borderRadius: ms(8),
    flexDirection: 'row',
    alignItems: 'center',
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
  },
  errorText: {
    color: '#991B1B',
    fontSize: ms(13),
    fontWeight: '600',
    marginLeft: s(8),
    flex: 1,
  },
  rideOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)', // Semi-transparent overlay
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
    elevation: 30, // For Android
  },
  rideScrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    paddingBottom: vs(16),
    paddingHorizontal: s(8),
  },
  swipeBox: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingHorizontal: s(16),
    paddingTop: vs(12),
    borderTopLeftRadius: ms(24),
    borderTopRightRadius: ms(24),
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: -5 },
    elevation: 20,
    zIndex: 100,
  },
  swipeTitle: {
    textAlign: 'center',
    fontSize: ms(14),
    fontWeight: '700',
    color: '#1E293B',
  },
  swipeSub: {
    textAlign: 'center',
    fontSize: ms(12),
    color: '#64748B',
    marginBottom: vs(12),
  },
  offlineTabContainer: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    zIndex: 50,
    elevation: 5,
    alignItems: 'center',
    marginTop: vs(-1), // Small overlap for seamless join
  },
  confirmModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: s(20),
  },
  confirmModalBox: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: ms(24),
    padding: s(24),
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  confirmIconRing: {
    width: s(100),
    height: s(100),
    borderRadius: ms(50),
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: vs(16),
  },
  confirmModalTitle: {
    fontSize: ms(22),
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: vs(8),
    textAlign: 'center',
  },
  confirmModalSub: {
    fontSize: ms(14),
    color: '#64748B',
    textAlign: 'center',
    marginBottom: vs(24),
  },
  confirmModalBtn: {
    width: '100%',
    backgroundColor: '#2563EB',
    paddingVertical: vs(16),
    borderRadius: ms(16),
    alignItems: 'center',
  },
  confirmModalBtnText: {
    color: '#fff',
    fontSize: ms(16),
    fontWeight: '700',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    padding: ms(24),
    paddingTop: ms(12),
    borderTopLeftRadius: ms(24),
    borderTopRightRadius: ms(24),
    alignItems: 'center',
    width: '100%',
  },
  dragHandle: {
    width: ms(40),
    height: ms(4),
    backgroundColor: '#E2E8F0',
    borderRadius: ms(2),
    marginBottom: vs(16),
  },
  sheetTitle: {
    fontSize: ms(20),
    fontWeight: '700',
    marginBottom: vs(8),
    textAlign: 'center',
  },
  sheetSubtitle: {
    fontSize: ms(14),
    textAlign: 'center',
    marginBottom: vs(24),
  },
  sheetConfirmBtn: {
    paddingVertical: vs(14),
    borderRadius: ms(12),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: vs(12),
  },
  sheetConfirmBtnText: {
    color: '#fff',
    fontSize: ms(16),
    fontWeight: '700',
  },
});
