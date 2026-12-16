import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  ActivityIndicator,
  Platform,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { Camera, useCameraDevice } from 'react-native-vision-camera';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { useAppTheme } from '../../context/ThemeContext';
import { Text } from '../../Components';
import { RootState } from '../../redux/store';
import { setUser } from '../../redux/userSlice';
import { storage } from '../../service/utils/storage';
import { useStartDrivingTestSessionMutation } from '../../service/driverApi';
import DualCameraService, { ImuSample } from '../../services/DualCameraService';
import VoiceGuidanceService, { VoiceLanguage } from '../../services/VoiceGuidanceService';
import { RearFramingGuide, FrontFramingGuide } from '../../assets/svg/drivingtest';
import { MountTiltLevel } from '../../Components/DrivingTest/ManeuverVisuals';
import { LiveDrivingTest_Nav } from '../../Navigations/navigations';

const PHONE_HOLDER_IMG = require('../../assets/images/drivingtest/phone_holder_mount.png');

const MountCalibrationScreen = ({ navigation, route }: any) => {
  const { theme, isDark } = useAppTheme();
  const fonts = theme.fonts as any;
  const { t } = useTranslation();
  const isFocused = useIsFocused();
  const dispatch = useDispatch();

  const user = useSelector((state: RootState) => state.userSlice.user);
  const driverId = user?.id || user?._id || user?.driverId || '';

  const [startSession] = useStartDrivingTestSessionMutation();

  const groundInfo = route?.params?.groundInfo;
  const coursePlan = route?.params?.coursePlan;
  const voiceLang: VoiceLanguage = route?.params?.voiceLang || 'en';
  const supportsConcurrentCamera = Boolean(route?.params?.supportsConcurrentCamera);
  const deviceModel = route?.params?.deviceModel || Platform.OS;

  const backDevice = useCameraDevice('back');
  const frontDevice = useCameraDevice('front');
  const [hasPermission, setHasPermission] = useState(false);
  const [previewMode, setPreviewMode] = useState<'REAR' | 'FRONT'>('REAR');
  const [releaseCameraForTest, setReleaseCameraForTest] = useState(false);

  // IMU Calibration State
  const [hasLiveImu, setHasLiveImu] = useState(false);
  const [pitchDeg, setPitchDeg] = useState(78);
  const [rollDeg, setRollDeg] = useState(0);
  const [isUpright, setIsUpright] = useState(false);
  const [isSteady, setIsSteady] = useState(false);
  const [manualHolderConfirmed, setManualHolderConfirmed] = useState(false);
  const steadySinceRef = useRef<number | null>(null);
  const lastAccelMagRef = useRef<number | null>(null);

  // Countdown & Launch State
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (countdownSec === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [countdownSec]);

  useEffect(() => {
    DualCameraService.setKeepScreenAwake(true);
    VoiceGuidanceService.setLanguage(voiceLang);
    Camera.requestCameraPermission()
      .then((perm) => setHasPermission(perm === 'granted'))
      .catch(() => setHasPermission(false));

    const unsubscribeImu = DualCameraService.subscribeToImu((sample: ImuSample) => {
      setHasLiveImu(true);
      setPitchDeg(Math.round(sample.pitchDeg));
      setRollDeg(Math.round(sample.rollDeg));

      const uprightNow = sample.pitchDeg >= 45 && Math.abs(sample.rollDeg) <= 35;
      setIsUpright(uprightNow);

      const accelMag = Math.sqrt(
        sample.accelX * sample.accelX +
          sample.accelY * sample.accelY +
          sample.accelZ * sample.accelZ
      );
      const delta =
        lastAccelMagRef.current === null ? 0 : Math.abs(accelMag - lastAccelMagRef.current);
      lastAccelMagRef.current = accelMag;

      if (uprightNow && delta < 0.65 && Math.abs(sample.gyroZ) < 0.25) {
        if (steadySinceRef.current === null) {
          steadySinceRef.current = sample.timestamp;
        } else if (sample.timestamp - steadySinceRef.current >= 2200) {
          setIsSteady(true);
        }
      } else {
        steadySinceRef.current = null;
        setIsSteady(false);
      }
    });

    return () => {
      unsubscribeImu();
      DualCameraService.setKeepScreenAwake(false);
    };
  }, [voiceLang]);

  const mountReady = hasLiveImu ? isUpright && isSteady : manualHolderConfirmed;

  const launchDrivingScreen = async (sessionId: string | null, isLocalDevBypass = false) => {
    setReleaseCameraForTest(true);

    const mountCalibration = {
      pitchDeg,
      rollDeg,
      calibratedAt: Date.now(),
    };

    const persistAndNavigate = async () => {
      await storage.set('ACTIVE_DRIVING_TEST_SESSION', {
        sessionId: sessionId || `local_dev_${Date.now()}`,
        driverId,
        routeId: groundInfo?.groundId || 'f208aa3e-184f-482f-aace-e96f29a312a1',
        startTime: Date.now(),
        activeCheckpointIndex: 0,
        subState: 'APPROACHING',
        reverseSubPhase: 'ALIGN_BEFORE_REVERSE',
        activeArcGateIndex: 0,
        totalDistanceMeters: 0,
        groundInfo,
        coursePlan,
        mountCalibration,
        voiceLang,
        isLocalDevBypass,
      });

      // Dispatch IN_PROGRESS only after the 5s countdown finishes so RootNavigation recovery does not interrupt countdown
      if (!isLocalDevBypass) {
        dispatch(setUser({ onboarding_status: 'DRIVING_TEST_IN_PROGRESS' }));
      }

      navigation.replace(LiveDrivingTest_Nav, {
        sessionId,
        supportsConcurrentCamera,
        deviceModel,
        voiceLang,
        groundInfo,
        coursePlan,
        mountCalibration,
        isLocalDevBypass,
      });
    };

    // 5-second hands-free countdown so driver puts hands on wheel before cameras spin up
    setCountdownSec(5);
    const countdownWords: Record<VoiceLanguage, string> = {
      en: 'Phone holder locked. Place both hands on the steering wheel. Test starts in 5, 4, 3, 2, 1.',
      ta: 'போன் ஹோல்டர் தயார். இரு கைகளையும் ஸ்டியரிங்கில் வைக்கவும். 5, 4, 3, 2, 1 இல் சோதனை தொடங்கும்.',
      hi: 'फोन होल्डर तैयार है। दोनों हाथ स्टीयरिंग पर रखें। टेस्ट 5, 4, 3, 2, 1 में शुरू होगा।',
    };
    VoiceGuidanceService.speakPriority(countdownWords[voiceLang], { language: voiceLang });

    let remaining = 5;
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
    }
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (!isMountedRef.current) {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        return;
      }
      if (remaining > 0) {
        setCountdownSec(remaining);
      } else {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownSec(null);
        persistAndNavigate();
      }
    }, 1000);
  };

  const handleStartTest = async () => {
    if (!mountReady || isStartingSession || countdownSec !== null) return;
    setStartError(null);
    setIsStartingSession(true);

    try {
      const mountCalibration = {
        pitchDeg,
        rollDeg,
        calibratedAt: Date.now(),
      };

      const res = await startSession({
        driverId,
        routeId: groundInfo?.groundId || 'f208aa3e-184f-482f-aace-e96f29a312a1',
        testMode: 'EMPTY_GROUND',
        deviceModel,
        simultaneousCameraSupported: supportsConcurrentCamera,
        groundInfo,
        mountCalibration,
        checkpoints: coursePlan?.checkpoints || [],
      }).unwrap();

      if (!res?.sessionId) {
        throw new Error('Server did not issue an active driving test session ID.');
      }

      setIsStartingSession(false);
      await launchDrivingScreen(res.sessionId, false);
    } catch (err: any) {
      setIsStartingSession(false);
      setStartError(
        err?.data?.message ||
          err?.message ||
          'Unable to start test session with server. Check mobile data and retry.'
      );
    }
  };

  const activeCameraDevice = previewMode === 'REAR' ? backDevice : frontDevice;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={[fonts.bold, styles.headerTitle, { color: theme.colors.text }]}>
          {t('mount_calibration_title', 'Phone Holder & Camera Check')}
        </Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* CAMERA PREVIEW SWITCH */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, previewMode === 'REAR' && styles.tabBtnActive]}
            onPress={() => setPreviewMode('REAR')}
          >
            <Ionicons
              name="car-outline"
              size={16}
              color={previewMode === 'REAR' ? '#FFFFFF' : '#64748B'}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.tabText, previewMode === 'REAR' && { color: '#FFFFFF' }]}>
              1. Rear Road View
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, previewMode === 'FRONT' && styles.tabBtnActive]}
            onPress={() => setPreviewMode('FRONT')}
          >
            <Ionicons
              name="person-outline"
              size={16}
              color={previewMode === 'FRONT' ? '#FFFFFF' : '#64748B'}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.tabText, previewMode === 'FRONT' && { color: '#FFFFFF' }]}>
              2. Front Cabin View
            </Text>
          </TouchableOpacity>
        </View>

        {/* CAMERA VIEWFINDER + FRAMING SVG RETICLE */}
        <View style={styles.cameraFrame}>
          {hasPermission && activeCameraDevice && !releaseCameraForTest ? (
            <Camera
              style={StyleSheet.absoluteFill}
              device={activeCameraDevice}
              isActive={isFocused && !releaseCameraForTest}
            />
          ) : (
            <Image source={PHONE_HOLDER_IMG} style={styles.fallbackImg} resizeMode="cover" />
          )}

          {/* SVG Framing Reticle Overlay */}
          <View style={styles.reticleOverlay} pointerEvents="none">
            {previewMode === 'REAR' ? (
              <RearFramingGuide width="92%" height="92%" />
            ) : (
              <FrontFramingGuide width="82%" height="92%" />
            )}
          </View>

          <View style={styles.frameHintPill}>
            <Text style={styles.frameHintText}>
              {previewMode === 'REAR'
                ? 'Align horizon on blue line • Hood below orange line'
                : 'Center your face inside green oval & steering wheel below'}
            </Text>
          </View>
        </View>

        {/* HOLDER STABILITY & TILT CALIBRATION CARD */}
        <View style={[styles.calibrationCard, { backgroundColor: theme.colors.card }]}>
          <View style={styles.calibLeft}>
            <MountTiltLevel
              pitchDeg={pitchDeg}
              rollDeg={rollDeg}
              isStable={isSteady}
              isUpright={isUpright}
              size={96}
            />
          </View>
          <View style={styles.calibRight}>
            <Text style={[fonts.bold, { fontSize: 14.5, color: theme.colors.text, marginBottom: 4 }]}>
              {hasLiveImu
                ? mountReady
                  ? 'Phone Holder Locked & Steady!'
                  : isUpright
                  ? 'Hold Still for 2 Seconds...'
                  : 'Mount Phone Upright in Holder'
                : 'Manual Holder Confirmation'}
            </Text>
            <Text style={{ fontSize: 12, color: isDark ? '#94A3B8' : '#64748B', lineHeight: 17 }}>
              {hasLiveImu
                ? `Tilt: ${pitchDeg}° upright • Roll: ${rollDeg}°\nKeep phone fixed on windshield or dash mount.`
                : 'Lock your phone firmly upright in the holder and confirm both camera angles above.'}
            </Text>

            {!hasLiveImu && (
              <TouchableOpacity
                style={styles.manualCheckRow}
                onPress={() => setManualHolderConfirmed((v) => !v)}
              >
                <Ionicons
                  name={manualHolderConfirmed ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={manualHolderConfirmed ? '#10B981' : '#94A3B8'}
                />
                <Text style={{ marginLeft: 8, fontSize: 12.5, fontWeight: '600', color: theme.colors.text }}>
                  Phone locked upright in holder
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* GROUND SUMMARY PILL */}
        <View
          style={[
            styles.summaryBox,
            { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0' },
          ]}
        >
          <Ionicons name="checkmark-done-circle" size={20} color="#10B981" style={{ marginRight: 8 }} />
          <Text style={{ flex: 1, fontSize: 12, color: theme.colors.text }}>
            Ground: <Text style={{ fontWeight: '700' }}>{groundInfo?.name || 'Empty Ground'}</Text> (
            {groundInfo?.footprintLengthM || 35}×{groundInfo?.footprintWidthM || 25}m) • Cones:{' '}
            {groundInfo?.conesUsed ? 'Placed (Optional)' : 'Virtual Markers'}
          </Text>
        </View>

        {startError && (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color="#EF4444" style={{ marginRight: 8 }} />
            <Text style={{ flex: 1, fontSize: 12, color: '#B91C1C' }}>{startError}</Text>
          </View>
        )}
      </ScrollView>

      {/* BOTTOM START CTA */}
      <View style={[styles.bottomBar, { borderTopColor: isDark ? '#334155' : '#E2E8F0' }]}>
        <TouchableOpacity
          style={[
            styles.startBtn,
            (!mountReady || isStartingSession) && { backgroundColor: isDark ? '#475569' : '#CBD5E1' },
          ]}
          disabled={!mountReady || isStartingSession}
          onPress={handleStartTest}
          activeOpacity={0.85}
        >
          {isStartingSession ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="shield-checkmark" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={[fonts.bold, styles.startBtnText]}>
                {t('start_test_countdown', "I'm Buckled In — Start Test")}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {__DEV__ && startError && (
          <TouchableOpacity
            style={styles.devBypassBtn}
            onPress={() => launchDrivingScreen(null, true)}
          >
            <Text style={styles.devBypassText}>Dev Offline Preview (QA Only)</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 5-SECOND HANDS-FREE COUNTDOWN OVERLAY */}
      <Modal visible={countdownSec !== null} transparent animationType="fade">
        <View style={styles.countdownOverlay}>
          <View style={styles.countdownCircle}>
            <Text style={[fonts.bold, styles.countdownNumber]}>{countdownSec}</Text>
          </View>
          <Text style={[fonts.bold, styles.countdownHeadline]}>
            Hands on Steering Wheel!
          </Text>
          <Text style={styles.countdownSub}>
            Do not touch your phone. Step 1 voice prompt starts automatically.
          </Text>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default MountCalibrationScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backBtn: { padding: 6 },
  headerTitle: { fontSize: 16.5 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(148, 163, 184, 0.16)',
  },
  tabBtnActive: {
    backgroundColor: '#2563EB',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
  cameraFrame: {
    height: 240,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
    marginBottom: 14,
  },
  fallbackImg: {
    width: '100%',
    height: '100%',
    opacity: 0.9,
  },
  reticleOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  frameHintPill: {
    position: 'absolute',
    bottom: 10,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
  frameHintText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  calibrationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    marginBottom: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  calibLeft: {
    marginRight: 12,
  },
  calibRight: {
    flex: 1,
  },
  manualCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    gap: 8,
  },
  startBtn: {
    flexDirection: 'row',
    height: 50,
    borderRadius: 12,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  startBtnText: { color: '#FFFFFF', fontSize: 15.5 },
  devBypassBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  devBypassText: {
    color: '#2563EB',
    fontSize: 12.5,
    fontWeight: '700',
  },
  countdownOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  countdownCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 6,
    borderColor: '#10B981',
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  countdownNumber: {
    fontSize: 54,
    color: '#FFFFFF',
  },
  countdownHeadline: {
    fontSize: 20,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 8,
  },
  countdownSub: {
    fontSize: 13.5,
    color: '#CBD5E1',
    textAlign: 'center',
  },
});
