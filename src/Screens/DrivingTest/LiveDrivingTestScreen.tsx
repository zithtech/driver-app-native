import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Platform,
  AppState,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Gesture,
  GestureDetector,
  TouchableOpacity as GHTouchableOpacity,
} from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
} from 'react-native-reanimated';
import MapView, { Marker, Polyline, Polygon, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useIsFocused } from '@react-navigation/native';
import { Camera, useCameraDevice } from 'react-native-vision-camera';
import { useAppTheme } from '../../context/ThemeContext';
import { Text } from '../../Components';
import VoiceGuidanceService, { VoiceLanguage } from '../../services/VoiceGuidanceService';
import DualCameraService, { DualCameraPreview } from '../../services/DualCameraService';
import DrivingTelemetryService, {
  RouteCheckpoint,
  TelemetryPoint,
  DrivingEvent,
  StepFlowStatus,
} from '../../services/DrivingTelemetryService';
import {
  generateEmptyGroundCourse,
  GroundCoursePlan,
} from '../../services/GroundCourseGenerator';
import {
  ManeuverPhaseIcon,
  DrivingStepPhase,
} from '../../Components/DrivingTest/ManeuverVisuals';
import { DrivingTestCompletion_Nav, DrivingTestIntro_Nav } from '../../Navigations/navigations';
import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '../../redux/store';
import { setUser } from '../../redux/userSlice';
import { storage } from '../../service/utils/storage';
import { PENDING_DRIVING_TEST_COMPLETION_KEY } from '../../utils/onboardingNavigation';
import {
  useStartDrivingTestSessionMutation,
  useSendDrivingTelemetryBatchMutation,
  useRecordCheckpointArrivalMutation,
} from '../../service/driverApi';

const PIP_WIDTH = 100;
const PIP_HEIGHT = 132;
const PIP_MIN_WIDTH = 76;
const PIP_MIN_HEIGHT = 36;
const PIP_EDGE_MARGIN = 12;
const PIP_POS_STORAGE_KEY = 'PIP_CAMERA_POSITION';

const STEP_SHORT_LABELS = ['Start', 'Brake', 'Round', 'Reverse', 'Finish'];

const getLocalizedPrompt = (cp: RouteCheckpoint | null, lang: VoiceLanguage): string => {
  if (!cp) return '';
  if (lang === 'ta') return cp.voicePromptTa || cp.voicePromptEn;
  if (lang === 'hi') return cp.voicePromptHi || cp.voicePromptEn;
  return cp.voicePromptEn;
};

const getLocalizedStepTitle = (cp: RouteCheckpoint | null, lang: VoiceLanguage): string => {
  if (!cp) return '';
  if (lang === 'ta') return cp.stepTitleTa || cp.stepTitleEn || cp.checkpointType;
  if (lang === 'hi') return cp.stepTitleHi || cp.stepTitleEn || cp.checkpointType;
  return cp.stepTitleEn || cp.checkpointType;
};

const getLocalizedAction = (cp: RouteCheckpoint | null, lang: VoiceLanguage): string => {
  if (!cp) return '';
  if (lang === 'ta') return cp.shortActionTa || cp.shortActionEn || cp.voicePromptTa;
  if (lang === 'hi') return cp.shortActionHi || cp.shortActionEn || cp.voicePromptHi || cp.voicePromptEn;
  return cp.shortActionEn || cp.voicePromptEn;
};

const LiveDrivingTestScreen = ({ navigation, route }: any) => {
  const { theme, isDark } = useAppTheme();
  const fonts = theme.fonts as any;
  const { t } = useTranslation();

  const mapRef = useRef<MapView>(null);
  const isFocused = useIsFocused();
  const [isAppForeground] = useState(true);

  const frontDevice = useCameraDevice('front');
  const frontCameraRef = useRef<Camera>(null);
  const [hasCameraPermission, setHasCameraPermission] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [frontRecActive, setFrontRecActive] = useState(false);
  const [rearRecActive, setRearRecActive] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const isRecordingRef = useRef(false);
  const isCompletingRef = useRef(false);
  const completeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iosFinalizeResolverRef = useRef<((path: string | null) => void) | null>(null);
  const recordedVideoPathRef = useRef<string | null>(null);
  const [isPipMinimized, setIsPipMinimized] = useState(false);

  const insets = useSafeAreaInsets();
  const windowDims = useWindowDimensions();
  const [containerSize, setContainerSize] = useState({
    width: windowDims.width,
    height: windowDims.height,
  });

  const defaultPipX = 16;
  const defaultPipY = Math.max(insets.top + 132, 178);

  const pipX = useSharedValue(defaultPipX);
  const pipY = useSharedValue(defaultPipY);
  const pipStartX = useSharedValue(defaultPipX);
  const pipStartY = useSharedValue(defaultPipY);
  const isPipDragging = useSharedValue(false);

  const getPipBounds = useCallback(
    (minimized: boolean) => {
      const w = minimized ? PIP_MIN_WIDTH : PIP_WIDTH;
      const h = minimized ? PIP_MIN_HEIGHT : PIP_HEIGHT;
      const minX = PIP_EDGE_MARGIN;
      const maxX = Math.max(minX, containerSize.width - w - PIP_EDGE_MARGIN);
      const minY = Math.max(insets.top + 8, PIP_EDGE_MARGIN);
      const maxY = Math.max(minY, containerSize.height - insets.bottom - h - PIP_EDGE_MARGIN);
      return { minX, maxX, minY, maxY };
    },
    [containerSize.width, containerSize.height, insets.top, insets.bottom]
  );

  const pipBounds = useSharedValue(getPipBounds(false));

  useEffect(() => {
    const bounds = getPipBounds(isPipMinimized);
    pipBounds.value = bounds;

    const clampedX = Math.min(Math.max(pipX.value, bounds.minX), bounds.maxX);
    const clampedY = Math.min(Math.max(pipY.value, bounds.minY), bounds.maxY);
    if (clampedX !== pipX.value) {
      pipX.value = withSpring(clampedX, { damping: 20, stiffness: 220 });
    }
    if (clampedY !== pipY.value) {
      pipY.value = withSpring(clampedY, { damping: 20, stiffness: 220 });
    }
  }, [isPipMinimized, getPipBounds, pipBounds, pipX, pipY]);

  useEffect(() => {
    let mounted = true;
    storage.get(PIP_POS_STORAGE_KEY).then((saved) => {
      if (!mounted) return;
      if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
        const bounds = getPipBounds(isPipMinimized);
        pipX.value = Math.min(Math.max(saved.x, bounds.minX), bounds.maxX);
        pipY.value = Math.min(Math.max(saved.y, bounds.minY), bounds.maxY);
      }
    });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistPipPosition = useCallback((x: number, y: number) => {
    storage.set(PIP_POS_STORAGE_KEY, { x: Math.round(x), y: Math.round(y) });
  }, []);

  const pipPanGesture = Gesture.Pan()
    .minDistance(8)
    .onStart(() => {
      pipStartX.value = pipX.value;
      pipStartY.value = pipY.value;
      isPipDragging.value = true;
    })
    .onUpdate((event) => {
      const bounds = pipBounds.value;
      const nextX = pipStartX.value + event.translationX;
      const nextY = pipStartY.value + event.translationY;
      pipX.value = Math.min(Math.max(nextX, bounds.minX), bounds.maxX);
      pipY.value = Math.min(Math.max(nextY, bounds.minY), bounds.maxY);
    })
    .onEnd(() => {
      const bounds = pipBounds.value;
      const finalX = Math.min(Math.max(pipX.value, bounds.minX), bounds.maxX);
      const finalY = Math.min(Math.max(pipY.value, bounds.minY), bounds.maxY);
      pipX.value = finalX;
      pipY.value = finalY;
      runOnJS(persistPipPosition)(finalX, finalY);
    })
    .onFinalize(() => {
      isPipDragging.value = false;
    });

  const pipAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pipX.value },
      { translateY: pipY.value },
      { scale: withSpring(isPipDragging.value ? 1.04 : 1, { damping: 18, stiffness: 250 }) },
    ],
    borderColor: isPipDragging.value ? '#3B82F6' : 'rgba(255, 255, 255, 0.28)',
  }));

  // Course, Session & Live Telemetry States
  const [coursePlan, setCoursePlan] = useState<GroundCoursePlan | null>(
    route?.params?.coursePlan || null
  );
  const [groundInfo, setGroundInfo] = useState<any>(route?.params?.groundInfo || null);
  const groundInfoRef = useRef<any>(route?.params?.groundInfo || null);
  const isLocalDevBypassRef = useRef<boolean>(Boolean(route?.params?.isLocalDevBypass));

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const sessionStartMsRef = useRef<number>(Date.now());
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [currentLocation, setCurrentLocation] = useState<TelemetryPoint>({
    timestamp: Date.now(),
    latitude: route?.params?.groundInfo?.centerLat || 13.0827,
    longitude: route?.params?.groundInfo?.centerLng || 80.2707,
    speedKmh: 0,
    heading: 0,
    accuracy: 5,
  });

  const [activeCheckpoint, setActiveCheckpoint] = useState<RouteCheckpoint | null>(
    route?.params?.coursePlan?.checkpoints?.[0] || null
  );
  const [activeCheckpointIndex, setActiveCheckpointIndex] = useState(0);
  const [stepFlow, setStepFlow] = useState<StepFlowStatus>(() =>
    DrivingTelemetryService.getStepFlowStatus()
  );

  const initialLang: VoiceLanguage = route?.params?.voiceLang || 'en';
  const [language, setLanguage] = useState<VoiceLanguage>(initialLang);
  const languageRef = useRef<VoiceLanguage>(initialLang);
  languageRef.current = language;

  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [showAbortModal, setShowAbortModal] = useState(false);

  const user = useSelector((state: RootState) => state.userSlice.user);
  const driverId = user?.id || user?._id || user?.driverId || '';
  const dispatch = useDispatch();

  const [startSession] = useStartDrivingTestSessionMutation();
  const [sendTelemetry] = useSendDrivingTelemetryBatchMutation();
  const [recordCheckpoint] = useRecordCheckpointArrivalMutation();
  const [sessionId, setSessionId] = useState<string | null>(route?.params?.sessionId || null);
  const sessionIdRef = useRef<string | null>(route?.params?.sessionId || null);

  // Simulation Controller States (Dev / QA Builds Only)
  const [isSimulating, setIsSimulating] = useState(false);
  const [simSpeedMultiplier, setSimSpeedMultiplier] = useState(1);
  const [isSimOverlayExpanded, setIsSimOverlayExpanded] = useState(false);

  // Request Camera Permission & Keep Screen Awake
  useEffect(() => {
    DualCameraService.setKeepScreenAwake(true);
    VoiceGuidanceService.setLanguage(initialLang);
    (async () => {
      try {
        const camPerm = await Camera.requestCameraPermission();
        setHasCameraPermission(camPerm === 'granted');
      } catch (e) {
        console.warn('[LiveDrivingTest] Camera permission error:', e);
      }
    })();

    return () => {
      DualCameraService.setKeepScreenAwake(false);
    };
  }, [initialLang]);

  // Start Native Dual Camera Recording once permission + sessionId are ready on Android
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (!hasCameraPermission || !sessionId || isRecordingRef.current || isCompletingRef.current) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        isRecordingRef.current = true;
        const startRes = await DualCameraService.startDualRecording(sessionId);
        if (cancelled) {
          await DualCameraService.cancelDualRecording();
          return;
        }
        if (startRes) {
          setIsRecordingVideo(true);
          setRearRecActive(Boolean(startRes.rearActive));
          setFrontRecActive(Boolean(startRes.frontActive));
          setRecordingError(null);
        }
      } catch (err: any) {
        isRecordingRef.current = false;
        setIsRecordingVideo(false);
        setRearRecActive(false);
        setFrontRecActive(false);
        setRecordingError(err?.message || 'Camera failed to start');
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hasCameraPermission, sessionId]);

  const startIosVideoRecording = async () => {
    if (Platform.OS === 'android') return;
    if (frontCameraRef.current && !isRecordingRef.current && hasCameraPermission) {
      try {
        isRecordingRef.current = true;
        setIsRecordingVideo(true);
        setFrontRecActive(true);
        frontCameraRef.current.startRecording({
          fileType: 'mp4',
          videoCodec: 'h264',
          onRecordingFinished: (video) => {
            recordedVideoPathRef.current = video.path;
            if (iosFinalizeResolverRef.current) {
              iosFinalizeResolverRef.current(video.path);
              iosFinalizeResolverRef.current = null;
            }
          },
          onRecordingError: () => {
            isRecordingRef.current = false;
            setIsRecordingVideo(false);
            setFrontRecActive(false);
            if (iosFinalizeResolverRef.current) {
              iosFinalizeResolverRef.current(null);
              iosFinalizeResolverRef.current = null;
            }
          },
        });
      } catch {
        isRecordingRef.current = false;
        setIsRecordingVideo(false);
        setFrontRecActive(false);
      }
    }
  };

  // AppState monitoring
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        DrivingTelemetryService.startTracking();
        storage.get('ACTIVE_DRIVING_TEST_SESSION').then((savedSession) => {
          if (savedSession?.startTime) {
            const actualElapsed = Math.max(0, Math.floor((Date.now() - savedSession.startTime) / 1000));
            setElapsedSeconds(actualElapsed);
          }
        });
      }
    });
    return () => subscription.remove();
  }, []);

  // Initialize Dynamic Ground Course, Session Rehydration, IMU & Telemetry Listeners
  useEffect(() => {
    let mounted = true;
    let activeSessionIdLocal = route?.params?.sessionId || '';

    const setupGroundSession = async () => {
      let resolvedCourse: GroundCoursePlan | null = route?.params?.coursePlan || null;
      let resolvedGround = route?.params?.groundInfo || null;
      let resolvedMountCalib = route?.params?.mountCalibration || null;
      let restoredStepIndex = 0;
      let restoredSubState: any = undefined;
      let restoredReversePhase: any = undefined;
      let restoredArcGateIndex = 0;
      let restoredDistanceM = 0;
      let restoredEvents: DrivingEvent[] | undefined = undefined;

      // 1. Rehydrate from AsyncStorage if returning after app restart/crash
      const cachedSession = await storage.get('ACTIVE_DRIVING_TEST_SESSION');
      if (cachedSession?.sessionId && (!driverId || cachedSession?.driverId === driverId)) {
        activeSessionIdLocal = cachedSession.sessionId;
        sessionIdRef.current = cachedSession.sessionId;
        if (mounted) setSessionId(cachedSession.sessionId);

        isLocalDevBypassRef.current = Boolean(cachedSession.isLocalDevBypass);
        if (cachedSession.startTime) {
          sessionStartMsRef.current = cachedSession.startTime;
          if (mounted) {
            setElapsedSeconds(Math.max(0, Math.floor((Date.now() - cachedSession.startTime) / 1000)));
          }
        }
        if (cachedSession.coursePlan) resolvedCourse = cachedSession.coursePlan;
        if (cachedSession.groundInfo) resolvedGround = cachedSession.groundInfo;
        if (cachedSession.mountCalibration) resolvedMountCalib = cachedSession.mountCalibration;
        if (cachedSession.voiceLang && mounted) {
          setLanguage(cachedSession.voiceLang);
          VoiceGuidanceService.setLanguage(cachedSession.voiceLang);
        }

        restoredStepIndex = cachedSession.activeCheckpointIndex || 0;
        restoredSubState = cachedSession.subState;
        restoredReversePhase = cachedSession.reverseSubPhase;
        restoredArcGateIndex = cachedSession.activeArcGateIndex || 0;
        restoredDistanceM = cachedSession.totalDistanceMeters || 0;
        restoredEvents = cachedSession.events;
      }

      // 2. Fallback: generate course dynamically at live GPS if no plan passed or cached
      if (!resolvedCourse) {
        const pos = await new Promise<{ lat: number; lng: number }>((resolve) => {
          Geolocation.getCurrentPosition(
            (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
            () =>
              resolve({
                lat: resolvedGround?.centerLat || 13.0827,
                lng: resolvedGround?.centerLng || 80.2707,
              }),
            { enableHighAccuracy: true, timeout: 6000, maximumAge: 5000 }
          );
        });
        resolvedCourse = generateEmptyGroundCourse({
          centerLat: pos.lat,
          centerLng: pos.lng,
          headingDeg: 0,
          footprintSize: 'STANDARD',
        });
        resolvedGround = resolvedGround || {
          source: 'CUSTOM_PINNED',
          name: 'Empty Ground',
          centerLat: pos.lat,
          centerLng: pos.lng,
          radiusMeters: resolvedCourse.geofenceRadiusMeters,
          headingDeg: 0,
          footprintWidthM: resolvedCourse.footprintWidthMeters,
          footprintLengthM: resolvedCourse.footprintLengthMeters,
          conesUsed: false,
        };
      }

      if (!mounted) return;

      setCoursePlan(resolvedCourse);
      setGroundInfo(resolvedGround);
      groundInfoRef.current = resolvedGround;

      DrivingTelemetryService.setGroundConfig(
        {
          centerLat: resolvedCourse.groundCenter.latitude,
          centerLng: resolvedCourse.groundCenter.longitude,
          geofenceMaxRadiusMeters: resolvedCourse.geofenceMaxAllowedRadiusMeters,
          hardSpeedLimitKmh: 25,
        },
        resolvedMountCalib
      );
      DrivingTelemetryService.setRouteCheckpoints(resolvedCourse.checkpoints);

      if (restoredStepIndex > 0 || restoredDistanceM > 0 || restoredArcGateIndex > 0) {
        DrivingTelemetryService.restoreCheckpointProgress({
          activeCheckpointIndex: restoredStepIndex,
          subState: restoredSubState,
          reverseSubPhase: restoredReversePhase,
          activeArcGateIndex: restoredArcGateIndex,
          totalDistanceMeters: restoredDistanceM,
          events: restoredEvents,
        });
      }

      const initialStep =
        resolvedCourse.checkpoints[
          Math.min(restoredStepIndex, resolvedCourse.checkpoints.length - 1)
        ] || resolvedCourse.checkpoints[0];
      setActiveCheckpointIndex(Math.min(restoredStepIndex, resolvedCourse.checkpoints.length - 1));
      setActiveCheckpoint(initialStep);
      setStepFlow(DrivingTelemetryService.getStepFlowStatus());
      setCurrentLocation((prev) => ({
        ...prev,
        latitude: resolvedCourse!.groundCenter.latitude,
        longitude: resolvedCourse!.groundCenter.longitude,
      }));

      // 3. Create remote session if somehow entered without sessionId (non-bypass)
      if (!activeSessionIdLocal && driverId && !isLocalDevBypassRef.current) {
        try {
          const res = await startSession({
            driverId,
            routeId: resolvedGround?.groundId || 'f208aa3e-184f-482f-aace-e96f29a312a1',
            testMode: 'EMPTY_GROUND',
            deviceModel: route?.params?.deviceModel || Platform.OS,
            simultaneousCameraSupported: Boolean(route?.params?.supportsConcurrentCamera),
            groundInfo: resolvedGround,
            mountCalibration: resolvedMountCalib,
            checkpoints: resolvedCourse.checkpoints,
          }).unwrap();

          if (res?.sessionId && mounted) {
            activeSessionIdLocal = res.sessionId;
            sessionIdRef.current = res.sessionId;
            setSessionId(res.sessionId);
            await storage.set('ACTIVE_DRIVING_TEST_SESSION', {
              sessionId: res.sessionId,
              driverId,
              startTime: sessionStartMsRef.current,
              activeCheckpointIndex: 0,
              groundInfo: resolvedGround,
              coursePlan: resolvedCourse,
              mountCalibration: resolvedMountCalib,
              voiceLang: languageRef.current,
            });
            dispatch(setUser({ onboarding_status: 'DRIVING_TEST_IN_PROGRESS' }));
          }
        } catch (e) {
          console.warn('[LiveDrivingTest] Session start fallback warning:', e);
        }
      }

      // 4. Speak active step instruction
      if (initialStep) {
        VoiceGuidanceService.speakPriority(getLocalizedPrompt(initialStep, languageRef.current), {
          checkpointId: initialStep.id,
          language: languageRef.current,
        });
      }
    };

    setupGroundSession();
    DrivingTelemetryService.startTracking();

    const unsubscribeImu = DualCameraService.subscribeToImu((sample) => {
      DrivingTelemetryService.ingestImuSample(sample);
    });

    const telemetryInterval = setInterval(() => {
      const activeId = sessionIdRef.current || activeSessionIdLocal;
      if (activeId && !isLocalDevBypassRef.current) {
        const batch = DrivingTelemetryService.flushTelemetryBatch();
        if (batch.length > 0) {
          sendTelemetry({ sessionId: activeId, telemetryPoints: batch });
        }
      }
    }, 5000);

    const removeLocationListener = DrivingTelemetryService.onLocationUpdate((point) => {
      setCurrentLocation(point);
      setCurrentSpeed(point.speedKmh);

      mapRef.current?.animateCamera({
        center: { latitude: point.latitude, longitude: point.longitude },
        heading: point.heading,
        pitch: 35,
        zoom: 19,
      });
    });

    const removeStepFlowListener = DrivingTelemetryService.onStepFlowUpdate((status) => {
      setStepFlow(status);
    });

    const removeVoiceHintListener = DrivingTelemetryService.onVoiceHint((hint) => {
      const lang = languageRef.current;
      const msg = lang === 'ta' ? hint.ta : lang === 'hi' ? hint.hi : hint.en;
      if (hint.priority) {
        VoiceGuidanceService.speakPriority(msg, { language: lang });
      } else {
        VoiceGuidanceService.speak(msg, { language: lang });
      }
    });

    const removeCheckpointListener = DrivingTelemetryService.onCheckpointReached((cp, completedIndex) => {
      const allCps = DrivingTelemetryService.getAllCheckpoints();
      const upcomingIndex = completedIndex + 1;

      storage.get('ACTIVE_DRIVING_TEST_SESSION').then((saved) => {
        if (saved?.sessionId) {
          storage.set('ACTIVE_DRIVING_TEST_SESSION', {
            ...saved,
            activeCheckpointIndex: Math.min(upcomingIndex, Math.max(0, allCps.length - 1)),
            totalDistanceMeters: DrivingTelemetryService.getTotalDistanceMeters(),
            events: DrivingTelemetryService.getEventLogs(),
          });
        }
      });

      const activeId = sessionIdRef.current || activeSessionIdLocal;
      if (activeId && !isLocalDevBypassRef.current) {
        recordCheckpoint({
          sessionId: activeId,
          checkpointId: cp.id,
          reachedAt: cp.reachedAt || Date.now(),
          speedKmh: Math.round(pointSpeedRef.current),
        });
      }

      const nextCp = allCps[upcomingIndex];
      if (nextCp) {
        setActiveCheckpointIndex(upcomingIndex);
        setActiveCheckpoint(nextCp);
        VoiceGuidanceService.speakPriority(getLocalizedPrompt(nextCp, languageRef.current), {
          checkpointId: nextCp.id,
          language: languageRef.current,
        });
      } else {
        const finishWords: Record<VoiceLanguage, string> = {
          en: 'All 5 ground steps completed! Securing your driving assessment.',
          ta: 'அனைத்து 5 மைதான சோதனைப் படிகளும் முடிந்தன! உங்கள் மதிப்பீடு சேமிக்கப்படுகிறது.',
          hi: 'सभी 5 मैदान चरण पूरे हुए! आपका ड्राइविंग मूल्यांकन सुरक्षित किया जा रहा है।',
        };
        VoiceGuidanceService.speakPriority(finishWords[languageRef.current], {
          language: languageRef.current,
        });
        completeTimeoutRef.current = setTimeout(() => {
          handleCompleteTestRef.current();
        }, 2000);
      }
    });

    const removeEventListener = DrivingTelemetryService.onEventTriggered((ev: DrivingEvent) => {
      const lang = languageRef.current;
      if (ev.type === 'OVERSPEED') {
        VoiceGuidanceService.speakPriority(
          lang === 'ta'
            ? 'மைதான வேக வரம்பை மீறாதீர்கள். வேகத்தை குறைக்கவும்.'
            : lang === 'hi'
            ? 'मैदान गति सीमा से अधिक है। कृपया गति कम करें।'
            : 'Ground speed limit exceeded. Please slow down below 25 kilometers per hour.'
        );
      } else if (ev.type === 'HARSH_BRAKE') {
        VoiceGuidanceService.speak(
          lang === 'ta'
            ? 'திடீர் பிரேக் பதிவு செய்யப்பட்டது. மென்மையாக பிரேக் செய்யவும்.'
            : lang === 'hi'
            ? 'तेज ब्रेक दर्ज हुआ। कृपया आराम से ब्रेक लगाएं।'
            : 'Harsh braking detected. Apply smooth progressive braking.'
        );
      } else if (ev.type === 'OUT_OF_GROUND') {
        VoiceGuidanceService.speakPriority(
          lang === 'ta'
            ? 'எச்சரிக்கை! மைதான எல்லையை விட்டு வெளியேறுகிறீர்கள். உள்ளே திரும்பவும்.'
            : lang === 'hi'
            ? 'चेतावनी! आप टेस्ट मैदान की सीमा से बाहर जा रहे हैं। वापस अंदर आएं।'
            : 'Warning! You are leaving the marked empty ground boundary. Return inside.'
        );
      } else if (ev.type === 'MOUNT_MOVED') {
        VoiceGuidanceService.speakPriority(
          lang === 'ta'
            ? 'போனைத் தொடாதீர்கள். ஹோல்டரில் நிலையாக வைக்கவும்.'
            : lang === 'hi'
            ? 'फोन को न छुएं। कृपया होल्डर में स्थिर रखें।'
            : 'Phone movement detected. Leave the phone locked in the holder.'
        );
      }
    });

    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      mounted = false;
      if (completeTimeoutRef.current) {
        clearTimeout(completeTimeoutRef.current);
        completeTimeoutRef.current = null;
      }
      clearInterval(timer);
      clearInterval(telemetryInterval);
      unsubscribeImu();
      removeLocationListener();
      removeStepFlowListener();
      removeVoiceHintListener();
      removeCheckpointListener();
      removeEventListener();
      DrivingTelemetryService.stopSimulation();
      DrivingTelemetryService.stopTracking();
      VoiceGuidanceService.stop();
      if (!isCompletingRef.current && Platform.OS === 'android') {
        DualCameraService.cancelDualRecording();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pointSpeedRef = useRef(0);
  pointSpeedRef.current = currentSpeed;

  const toggleLanguage = () => {
    const order: VoiceLanguage[] = ['en', 'ta', 'hi'];
    const nextLang = order[(order.indexOf(language) + 1) % order.length];
    setLanguage(nextLang);
    VoiceGuidanceService.setLanguage(nextLang);
  };

  const toggleAudio = () => {
    const nextMuted = !isAudioMuted;
    setIsAudioMuted(nextMuted);
    VoiceGuidanceService.setMuted(nextMuted);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleToggleSimulation = () => {
    if (isSimulating) {
      DrivingTelemetryService.pauseSimulation();
      setIsSimulating(false);
    } else {
      DrivingTelemetryService.startSimulation(simSpeedMultiplier);
      setIsSimulating(true);
    }
  };

  const handleChangeSimSpeed = (multiplier: number) => {
    setSimSpeedMultiplier(multiplier);
    DrivingTelemetryService.setSimulationSpeed(multiplier);
    if (!isSimulating) {
      DrivingTelemetryService.startSimulation(multiplier);
      setIsSimulating(true);
    }
  };

  const handleSkipToNextCheckpoint = () => {
    DrivingTelemetryService.skipToNextCheckpoint();
  };

  const handleSimulateViolation = (type: 'HARSH_BRAKE' | 'OVERSPEED' | 'RAPID_ACCEL') => {
    DrivingTelemetryService.triggerSimulatedViolation(type);
  };

  const handleFastForwardComplete = () => {
    DrivingTelemetryService.stopSimulation();
    setIsSimulating(false);
    handleCompleteTest();
  };

  const handleCompleteTest = async () => {
    if (isCompletingRef.current) return;
    isCompletingRef.current = true;

    DrivingTelemetryService.stopTracking();
    VoiceGuidanceService.stop();

    const activeId = sessionIdRef.current || sessionId;
    if (activeId && !isLocalDevBypassRef.current) {
      try {
        const remainingBatch = DrivingTelemetryService.flushTelemetryBatch();
        if (remainingBatch.length > 0) {
          await sendTelemetry({ sessionId: activeId, telemetryPoints: remainingBatch });
        }
      } catch (e) {
        console.warn('[LiveDrivingTest] Final telemetry flush warning:', e);
      }
    }

    let rearVideoPath: string | null = null;
    let rearFileSizeBytes = 0;
    let frontVideoPath: string | null = null;
    let frontFileSizeBytes = 0;
    let recordingDurationMs = 0;

    if (Platform.OS === 'android') {
      try {
        const recResult = await DualCameraService.stopDualRecording();
        if (recResult) {
          rearVideoPath = recResult.rearVideoPath;
          rearFileSizeBytes = recResult.rearFileSizeBytes || 0;
          frontVideoPath = recResult.frontVideoPath;
          frontFileSizeBytes = recResult.frontFileSizeBytes || 0;
          recordingDurationMs = recResult.durationMs || 0;
        }
      } catch (e) {
        console.warn('[LiveDrivingTest] Native stopDualRecording error:', e);
      }
    } else if (frontCameraRef.current && isRecordingRef.current) {
      try {
        const finalizedPath = await new Promise<string | null>((resolve) => {
          iosFinalizeResolverRef.current = resolve;
          setTimeout(() => {
            if (iosFinalizeResolverRef.current === resolve) {
              iosFinalizeResolverRef.current = null;
              resolve(recordedVideoPathRef.current);
            }
          }, 5000);
          frontCameraRef.current?.stopRecording().catch(() => {
            resolve(recordedVideoPathRef.current);
          });
        });
        frontVideoPath = finalizedPath || recordedVideoPathRef.current;
      } catch (e) {
        console.warn('[LiveDrivingTest] iOS stopRecording error:', e);
      }
    }

    isRecordingRef.current = false;
    setIsRecordingVideo(false);
    setFrontRecActive(false);
    setRearRecActive(false);

    const actualElapsedSeconds = Math.max(
      1,
      Math.floor((Date.now() - sessionStartMsRef.current) / 1000)
    );

    const completionParams = {
      sessionId: activeId,
      driverId,
      elapsedSeconds: actualElapsedSeconds,
      totalDistanceMeters: DrivingTelemetryService.getTotalDistanceMeters(),
      checkpointsCompleted: DrivingTelemetryService.getAllCheckpoints(),
      events: DrivingTelemetryService.getEventLogs(),
      groundMetadata: groundInfoRef.current,
      conesUsed: Boolean(groundInfoRef.current?.conesUsed),
      isLocalDevBypass: isLocalDevBypassRef.current,
      rearVideoPath,
      rearFileSizeBytes,
      frontVideoPath,
      frontFileSizeBytes,
      recordingDurationMs: recordingDurationMs || actualElapsedSeconds * 1000,
    };

    await storage.set(PENDING_DRIVING_TEST_COMPLETION_KEY, completionParams);
    await storage.remove('ACTIVE_DRIVING_TEST_SESSION');
    navigation.replace(DrivingTestCompletion_Nav, completionParams);
  };

  const handleCompleteTestRef = useRef(handleCompleteTest);
  handleCompleteTestRef.current = handleCompleteTest;

  const handleConfirmAbort = async () => {
    setShowAbortModal(false);
    isCompletingRef.current = true;
    if (completeTimeoutRef.current) {
      clearTimeout(completeTimeoutRef.current);
      completeTimeoutRef.current = null;
    }
    DrivingTelemetryService.stopTracking();
    VoiceGuidanceService.stop();
    DualCameraService.setKeepScreenAwake(false);

    if (Platform.OS === 'android') {
      await DualCameraService.cancelDualRecording();
    } else if (frontCameraRef.current && isRecordingRef.current) {
      try {
        await frontCameraRef.current.stopRecording();
      } catch {}
    }

    isRecordingRef.current = false;
    setIsRecordingVideo(false);
    setFrontRecActive(false);
    setRearRecActive(false);

    await storage.remove('ACTIVE_DRIVING_TEST_SESSION');
    dispatch(setUser({ onboarding_status: 'DRIVING_TEST_INTRO' }));
    navigation.navigate(DrivingTestIntro_Nav);
  };

  const checkpoints = coursePlan?.checkpoints || [];
  const totalSteps = checkpoints.length || 5;
  const activePhase: DrivingStepPhase =
    (activeCheckpoint?.checkpointType as DrivingStepPhase) || 'START_LAUNCH';

  return (
    <SafeAreaView
      style={styles.container}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setContainerSize((prev) =>
            prev.width === width && prev.height === height ? prev : { width, height }
          );
        }
      }}
    >
      {/* FULL-SCREEN SATELLITE MAP */}
      <MapView
        ref={mapRef}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        style={StyleSheet.absoluteFillObject}
        mapType="hybrid"
        initialRegion={{
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
          latitudeDelta: 0.001,
          longitudeDelta: 0.001,
        }}
        showsUserLocation
        followsUserLocation
        showsCompass={false}
      >
        {coursePlan && (
          <>
            {/* Geofence Boundary */}
            <Circle
              center={coursePlan.groundCenter}
              radius={coursePlan.geofenceMaxAllowedRadiusMeters}
              strokeColor={stepFlow.isOutOfGround ? '#EF4444' : 'rgba(245, 158, 11, 0.85)'}
              fillColor={stepFlow.isOutOfGround ? 'rgba(239, 68, 68, 0.16)' : 'rgba(245, 158, 11, 0.06)'}
              strokeWidth={2.5}
            />

            {/* Empty Ground Footprint */}
            <Polygon
              coordinates={coursePlan.footprintPolygon}
              strokeColor="#10B981"
              fillColor="rgba(16, 185, 129, 0.14)"
              strokeWidth={2}
            />

            {/* Reverse Parking Bay Highlight */}
            <Polygon
              coordinates={coursePlan.reverseBayPolygon}
              strokeColor={activePhase === 'REVERSE_PARK' ? '#FACC15' : '#38BDF8'}
              fillColor={
                activePhase === 'REVERSE_PARK'
                  ? 'rgba(250, 204, 21, 0.35)'
                  : 'rgba(56, 189, 248, 0.22)'
              }
              strokeWidth={2.5}
            />

            {/* Course Polyline */}
            <Polyline
              coordinates={coursePlan.routePolyline}
              strokeColor="#3B82F6"
              strokeWidth={4}
            />

            {/* Optional Physical Cone Reference Markers */}
            {groundInfo?.conesUsed &&
              coursePlan.optionalCones.map((cone, idx) => (
                <Marker
                  key={`cone_${idx}`}
                  coordinate={{ latitude: cone.lat, longitude: cone.lng }}
                  title={cone.label}
                  pinColor="#F97316"
                />
              ))}
          </>
        )}

        {/* 5 Maneuver Step Markers */}
        {checkpoints.map((cp, idx) => (
          <Marker
            key={cp.id}
            coordinate={{ latitude: cp.latitude, longitude: cp.longitude }}
            title={getLocalizedStepTitle(cp, language)}
            pinColor={
              idx < activeCheckpointIndex
                ? '#10B981'
                : idx === activeCheckpointIndex
                ? '#2563EB'
                : '#94A3B8'
            }
          />
        ))}

        {/* Active Round Loop Arc Gate Marker */}
        {activeCheckpoint?.checkpointType === 'ROUND_LOOP' &&
          activeCheckpoint.arcGates &&
          stepFlow.activeArcGateIndex < activeCheckpoint.arcGates.length && (
            <Marker
              coordinate={activeCheckpoint.arcGates[stepFlow.activeArcGateIndex]}
              title={`Round Gate ${stepFlow.activeArcGateIndex + 1}`}
              pinColor="#F59E0B"
            />
          )}

        {/* Active Reverse Pull-Past Align Marker (4A) */}
        {activeCheckpoint?.checkpointType === 'REVERSE_PARK' &&
          stepFlow.reverseSubPhase === 'ALIGN_BEFORE_REVERSE' &&
          activeCheckpoint.preStopZone && (
            <Marker
              coordinate={activeCheckpoint.preStopZone}
              title="4A: Stop & Align Here First"
              pinColor="#FACC15"
            />
          )}
      </MapView>

      {/* TOP FLOATING HUD: RECORDING PILLS + TIMER + 5-STEP STEPPER */}
      <View style={styles.topHudWrapper}>
        <View style={styles.topHud}>
          <View style={styles.recordingPillsRow}>
            <View style={[styles.recBadge, !frontRecActive && { borderColor: '#64748B', opacity: 0.75 }]}>
              <View style={[styles.recDot, !frontRecActive && { backgroundColor: '#94A3B8' }]} />
              <Text style={styles.recText}>{frontRecActive ? 'FRONT' : 'F-OFF'}</Text>
            </View>
            <View style={[styles.recBadge, { marginLeft: 6 }, !rearRecActive && { borderColor: '#64748B', opacity: 0.75 }]}>
              <View style={[styles.recDot, !rearRecActive && { backgroundColor: '#94A3B8' }]} />
              <Text style={styles.recText}>{rearRecActive ? 'REAR' : 'R-OFF'}</Text>
            </View>
          </View>

          <View style={styles.timerControlsRow}>
            <View style={styles.timerBadge}>
              <Ionicons name="time-outline" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.timerText}>{formatTime(elapsedSeconds)}</Text>
            </View>
            <TouchableOpacity style={styles.hudActionBtn} onPress={toggleLanguage}>
              <Text style={styles.langToggleText}>{language.toUpperCase()}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.hudActionBtn} onPress={toggleAudio}>
              <Ionicons name={isAudioMuted ? 'volume-mute' : 'volume-high'} size={17} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* GLANCEABLE 5-STEP HORIZONTAL STEPPER */}
        <View style={styles.stepperBar}>
          {STEP_SHORT_LABELS.map((label, idx) => {
            const done = idx < activeCheckpointIndex;
            const active = idx === activeCheckpointIndex;
            return (
              <View key={label} style={styles.stepperItem}>
                <View
                  style={[
                    styles.stepperDot,
                    done && { backgroundColor: '#10B981', borderColor: '#10B981' },
                    active && { backgroundColor: '#2563EB', borderColor: '#93C5FD' },
                  ]}
                >
                  {done ? (
                    <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                  ) : (
                    <Text style={styles.stepperDotText}>{idx + 1}</Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.stepperLabel,
                    active && { color: '#FFFFFF', fontWeight: '800' },
                    done && { color: '#6EE7B7' },
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>

        {/* REAL-TIME SAFETY WARNINGS */}
        {(stepFlow.isOutOfGround || stepFlow.isGpsAccuracyPoor || currentSpeed > 25) && (
          <View style={styles.alertBanner}>
            <Ionicons name="warning" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.alertBannerText}>
              {stepFlow.isOutOfGround
                ? 'OUTSIDE GROUND BOUNDARY — Return inside marked empty ground!'
                : currentSpeed > 25
                ? 'SPEED > 25 KM/H — Slow down inside empty ground!'
                : `WEAK GPS (±${stepFlow.gpsAccuracyMeters}m) — Stay in open sky area`}
            </Text>
          </View>
        )}
      </View>

      {/* DEV / QA SIMULATOR OVERLAY (DEV BUILDS ONLY) */}
      {__DEV__ && (
        <View style={[styles.devSimOverlayContainer, { top: insets.top + 114 }]} pointerEvents="box-none">
          {!isSimOverlayExpanded ? (
            <TouchableOpacity
              style={[styles.devSimPill, isSimulating && styles.devSimPillActive]}
              activeOpacity={0.8}
              onPress={() => setIsSimOverlayExpanded(true)}
            >
              <View style={[styles.devSimDot, { backgroundColor: isSimulating ? '#10B981' : '#F59E0B' }]} />
              <Ionicons name="car-sport" size={13} color="#FFF" style={{ marginRight: 4 }} />
              <Text style={styles.devSimPillText}>
                {isSimulating ? `SIM (${simSpeedMultiplier}x)` : 'GROUND SIM'}
              </Text>
              <Ionicons name="chevron-down" size={13} color="#94A3B8" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          ) : (
            <View style={styles.devSimCard}>
              <View style={styles.devSimCardHeader}>
                <Text style={styles.devSimTitle}>Empty Ground Simulator (QA/Dev)</Text>
                <TouchableOpacity onPress={() => setIsSimOverlayExpanded(false)}>
                  <Ionicons name="close" size={18} color="#94A3B8" />
                </TouchableOpacity>
              </View>
              <Text style={styles.devSimStatusText}>
                Step {activeCheckpointIndex + 1}/{totalSteps}: {activeCheckpoint?.checkpointType} •{' '}
                {stepFlow.subState}
              </Text>
              <View style={styles.devSimRow}>
                <TouchableOpacity
                  style={[styles.devSimBtn, isSimulating ? styles.devSimPauseBtn : styles.devSimPlayBtn]}
                  onPress={handleToggleSimulation}
                >
                  <Ionicons name={isSimulating ? 'pause' : 'play'} size={13} color="#FFF" style={{ marginRight: 4 }} />
                  <Text style={styles.devSimBtnText}>{isSimulating ? 'Pause' : 'Auto Drive'}</Text>
                </TouchableOpacity>
                <View style={styles.devSpeedGroup}>
                  {[1, 2, 5].map((spd) => (
                    <TouchableOpacity
                      key={spd}
                      style={[styles.devSpeedChip, simSpeedMultiplier === spd && styles.devSpeedChipActive]}
                      onPress={() => handleChangeSimSpeed(spd)}
                    >
                      <Text style={[styles.devSpeedText, simSpeedMultiplier === spd && styles.devSpeedTextActive]}>
                        {spd}x
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              <View style={[styles.devSimRow, { marginTop: 8 }]}>
                <TouchableOpacity
                  style={[styles.devSimActionBtn, { borderColor: '#3B82F6', backgroundColor: 'rgba(59, 130, 246, 0.25)' }]}
                  onPress={handleSkipToNextCheckpoint}
                >
                  <Text style={[styles.devSimActionText, { color: '#60A5FA' }]}>Complete Step</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.devSimActionBtn, { borderColor: '#10B981', backgroundColor: 'rgba(16, 185, 129, 0.25)' }]}
                  onPress={handleFastForwardComplete}
                >
                  <Text style={[styles.devSimActionText, { color: '#34D399' }]}>Finish Test</Text>
                </TouchableOpacity>
              </View>
              <View style={[styles.devSimRow, { marginTop: 8 }]}>
                <TouchableOpacity
                  style={[styles.devSimViolationBtn, { borderColor: '#F59E0B' }]}
                  onPress={() => handleSimulateViolation('OVERSPEED')}
                >
                  <Text style={[styles.devSimViolationText, { color: '#FBBF24' }]}>Overspeed</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.devSimViolationBtn, { borderColor: '#EF4444' }]}
                  onPress={() => handleSimulateViolation('HARSH_BRAKE')}
                >
                  <Text style={[styles.devSimViolationText, { color: '#F87171' }]}>Harsh Brake</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.devSimViolationBtn, { borderColor: '#A855F7' }]}
                  onPress={() => handleSimulateViolation('RAPID_ACCEL')}
                >
                  <Text style={[styles.devSimViolationText, { color: '#C084FC' }]}>Rapid Accel</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {/* DRAGGABLE CABIN PiP */}
      <GestureDetector gesture={pipPanGesture}>
        <Animated.View
          style={[
            styles.pipContainer,
            isPipMinimized && styles.pipContainerMinimized,
            pipAnimatedStyle,
          ]}
        >
          {Platform.OS === 'android' ? (
            hasCameraPermission && DualCameraPreview ? (
              <DualCameraPreview
                style={isPipMinimized ? { width: 1, height: 1, opacity: 0 } : StyleSheet.absoluteFill}
              />
            ) : (
              <View style={styles.pipFallbackBox}>
                <Ionicons name="videocam-outline" size={20} color="#94A3B8" />
                <Text style={styles.pipFallbackText}>{recordingError ? 'Cam Err' : 'Cabin'}</Text>
              </View>
            )
          ) : frontDevice && hasCameraPermission ? (
            <Camera
              ref={frontCameraRef}
              style={StyleSheet.absoluteFill}
              device={frontDevice}
              isActive={isFocused && isAppForeground}
              video={true}
              audio={false}
              onInitialized={() => startIosVideoRecording()}
            />
          ) : (
            <View style={styles.pipFallbackBox}>
              <Ionicons name="videocam-outline" size={20} color="#94A3B8" />
              <Text style={styles.pipFallbackText}>Cabin</Text>
            </View>
          )}

          {Platform.OS === 'android' && isRecordingVideo && !frontRecActive && !isPipMinimized && (
            <View style={styles.pipFallbackBox} pointerEvents="none">
              <Ionicons name="videocam-off-outline" size={18} color="#94A3B8" />
              <Text style={styles.pipFallbackText}>Rear Only</Text>
            </View>
          )}

          <View style={styles.pipHeader}>
            <View style={styles.pipRecPill}>
              <View style={[styles.pipRecDot, frontRecActive && styles.pipRecDotActive]} />
              <Text style={styles.pipRecText}>
                {isPipMinimized ? (isRecordingVideo ? 'REC' : 'CAM') : frontRecActive ? 'CABIN' : 'ROAD'}
              </Text>
            </View>
            <GHTouchableOpacity
              style={styles.pipMinBtn}
              onPress={() => setIsPipMinimized((prev) => !prev)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name={isPipMinimized ? 'scan-outline' : 'contract-outline'} size={12} color="#FFF" />
            </GHTouchableOpacity>
          </View>
        </Animated.View>
      </GestureDetector>

      {/* SPEEDOMETER GAUGE */}
      <View
        style={[
          styles.speedometerContainer,
          currentSpeed > 25 && { borderColor: '#EF4444' },
        ]}
      >
        <Text style={[fonts.bold, styles.speedValue]}>{Math.round(currentSpeed)}</Text>
        <Text style={styles.speedUnit}>KM/H</Text>
        <View style={styles.speedLimitBadge}>
          <Text style={styles.speedLimitText}>
            MAX {Math.min(25, activeCheckpoint?.speedLimitKmh || 25)}
          </Text>
        </View>
      </View>

      {/* BOTTOM HANDS-FREE INSTRUCTION CARD */}
      <View style={styles.bottomHud}>
        <View
          style={[
            styles.instructionCard,
            { backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)' },
          ]}
        >
          <View style={styles.instructionTopRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>
                STEP {activeCheckpointIndex + 1}/{totalSteps} •{' '}
                {stepFlow.distanceToTargetMeters}m
              </Text>
            </View>

            {/* Hold Steady Countdown Ring Pill */}
            {stepFlow.subState === 'HOLDING_STEADY' && stepFlow.dwellRemainingSec > 0 ? (
              <View style={styles.dwellPill}>
                <Ionicons name="hand-left" size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.dwellPillText}>
                  HOLD STILL: {stepFlow.dwellRemainingSec}s
                </Text>
              </View>
            ) : activeCheckpoint?.checkpointType === 'ROUND_LOOP' ? (
              <View style={styles.subPhasePill}>
                <Text style={styles.subPhaseText}>
                  CURVE {Math.min(stepFlow.activeArcGateIndex + 1, Math.max(1, stepFlow.totalArcGates))}/
                  {Math.max(1, stepFlow.totalArcGates)}
                </Text>
              </View>
            ) : activeCheckpoint?.checkpointType === 'REVERSE_PARK' ? (
              <View style={styles.subPhasePill}>
                <Text style={styles.subPhaseText}>
                  {stepFlow.reverseSubPhase === 'ALIGN_BEFORE_REVERSE'
                    ? '4A: PULL PAST'
                    : '4B: REVERSE'}
                </Text>
              </View>
            ) : null}

            <TouchableOpacity style={styles.abortBtn} onPress={() => setShowAbortModal(true)}>
              <Ionicons name="power" size={15} color="#EF4444" style={{ marginRight: 3 }} />
              <Text style={styles.abortBtnText}>Stop</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.actionBodyRow}>
            <ManeuverPhaseIcon phase={activePhase} size={42} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[fonts.bold, styles.stepHeadline, { color: theme.colors.text }]}>
                {getLocalizedStepTitle(activeCheckpoint, language)}
              </Text>
              <Text style={[styles.instructionTitle, { color: isDark ? '#CBD5E1' : '#334155' }]}>
                {stepFlow.overshootDetected
                  ? 'Moved past zone — slowly align back inside highlighted marker'
                  : getLocalizedAction(activeCheckpoint, language)}
              </Text>
            </View>
          </View>

          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${((activeCheckpointIndex + 1) / totalSteps) * 100}%` },
              ]}
            />
          </View>
        </View>
      </View>

      {/* EMERGENCY STOP MODAL */}
      <Modal visible={showAbortModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.card }]}>
            <Ionicons name="alert-circle" size={46} color="#EF4444" style={{ alignSelf: 'center', marginBottom: 10 }} />
            <Text style={[fonts.bold, styles.modalTitle, { color: theme.colors.text }]}>
              {t('emergency_stop_title', 'Stop Ground Driving Test?')}
            </Text>
            <Text style={[styles.modalDesc, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
              {t(
                'emergency_stop_desc',
                'Bring your vehicle to a safe complete stop inside the empty ground before exiting.'
              )}
            </Text>
            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowAbortModal(false)}>
                <Text style={styles.modalCancelText}>{t('resume', 'Resume')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalAbortBtn} onPress={handleConfirmAbort}>
                <Text style={styles.modalAbortText}>{t('abort_test', 'End Test')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default LiveDrivingTestScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  topHudWrapper: {
    position: 'absolute',
    top: 44,
    left: 14,
    right: 14,
    zIndex: 10,
  },
  topHud: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recordingPillsRow: { flexDirection: 'row', alignItems: 'center' },
  recBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  recDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    marginRight: 5,
  },
  recText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' },
  timerControlsRow: { flexDirection: 'row', alignItems: 'center' },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 16,
  },
  timerText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  hudActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  langToggleText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' },
  stepperBar: {
    marginTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  stepperItem: { alignItems: 'center', flex: 1 },
  stepperDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#334155',
    borderWidth: 1.5,
    borderColor: '#475569',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  stepperDotText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  stepperLabel: { color: '#94A3B8', fontSize: 9.5, fontWeight: '600' },
  alertBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(220, 38, 38, 0.92)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  alertBannerText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700', flex: 1 },
  pipContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: PIP_WIDTH,
    height: PIP_HEIGHT,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 2,
    zIndex: 20,
    elevation: 10,
  },
  pipContainerMinimized: { width: PIP_MIN_WIDTH, height: PIP_MIN_HEIGHT },
  pipFallbackBox: { flex: 1, backgroundColor: '#1E293B', justifyContent: 'center', alignItems: 'center' },
  pipFallbackText: { color: '#94A3B8', fontSize: 9, fontWeight: '600', marginTop: 2 },
  pipHeader: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 2,
  },
  pipRecPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 10,
  },
  pipRecDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#94A3B8', marginRight: 4 },
  pipRecDotActive: { backgroundColor: '#EF4444' },
  pipRecText: { color: '#FFFFFF', fontSize: 8, fontWeight: '700' },
  pipMinBtn: { backgroundColor: 'rgba(0, 0, 0, 0.65)', padding: 3, borderRadius: 10 },
  speedometerContainer: {
    position: 'absolute',
    right: 16,
    top: 175,
    width: 78,
    height: 88,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    borderWidth: 1.5,
    borderColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  speedValue: { color: '#FFFFFF', fontSize: 27 },
  speedUnit: { color: '#94A3B8', fontSize: 9, fontWeight: '700', marginTop: -2 },
  speedLimitBadge: {
    marginTop: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#EF4444',
  },
  speedLimitText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800' },
  bottomHud: { position: 'absolute', bottom: 20, left: 14, right: 14, zIndex: 10 },
  instructionCard: {
    padding: 14,
    borderRadius: 16,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  instructionTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 6,
  },
  stepBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  stepBadgeText: { color: '#4F46E5', fontSize: 10.5, fontWeight: '800' },
  dwellPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  dwellPillText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' },
  subPhasePill: {
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  subPhaseText: { color: '#EA580C', fontSize: 10, fontWeight: '800' },
  abortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
  },
  abortBtnText: { color: '#EF4444', fontSize: 11, fontWeight: '700' },
  actionBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  stepHeadline: { fontSize: 15, marginBottom: 2 },
  instructionTitle: { fontSize: 12.5, lineHeight: 17 },
  progressBarTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  progressBarFill: { height: '100%', backgroundColor: '#10B981' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: { width: '100%', maxWidth: 360, padding: 20, borderRadius: 16 },
  modalTitle: { fontSize: 17, textAlign: 'center', marginBottom: 8 },
  modalDesc: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 20 },
  modalBtnRow: { flexDirection: 'row', justifyContent: 'space-between' },
  modalCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  modalCancelText: { color: '#334155', fontSize: 14, fontWeight: '600' },
  modalAbortBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  modalAbortText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  devSimOverlayContainer: { position: 'absolute', left: 14, right: 14, zIndex: 15 },
  devSimPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  devSimPillActive: { borderColor: '#10B981', backgroundColor: 'rgba(6, 78, 59, 0.9)' },
  devSimDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  devSimPillText: { color: '#F8FAFC', fontSize: 10.5, fontWeight: '700' },
  devSimCard: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderWidth: 1,
    borderColor: '#334155',
  },
  devSimCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  devSimTitle: { color: '#F8FAFC', fontSize: 12, fontWeight: '700' },
  devSimStatusText: { color: '#94A3B8', fontSize: 11, marginBottom: 8 },
  devSimRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  devSimBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  devSimPlayBtn: { backgroundColor: '#2563EB' },
  devSimPauseBtn: { backgroundColor: '#D97706' },
  devSimBtnText: { color: '#FFF', fontSize: 11.5, fontWeight: '700' },
  devSpeedGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 8,
    padding: 2,
    gap: 2,
  },
  devSpeedChip: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  devSpeedChipActive: { backgroundColor: '#2563EB' },
  devSpeedText: { color: '#94A3B8', fontSize: 11, fontWeight: '700' },
  devSpeedTextActive: { color: '#FFF' },
  devSimActionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  devSimActionText: { fontSize: 11, fontWeight: '700' },
  devSimViolationBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  devSimViolationText: { fontSize: 10, fontWeight: '700' },
});
