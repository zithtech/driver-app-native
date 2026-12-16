import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Geolocation from 'react-native-geolocation-service';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';
import { Text } from '../../Components';
import DualCameraService, { DeviceCompatibilityReport } from '../../services/DualCameraService';
import VoiceGuidanceService, { VoiceLanguage } from '../../services/VoiceGuidanceService';
import { requestLocationPermission } from '../../service/utils/permission';
import { NearbyGroundSelection_Nav } from '../../Navigations/navigations';

interface DiagnosticItem {
  id: string;
  title: string;
  description: string;
  status: 'PENDING' | 'CHECKING' | 'PASSED' | 'FAILED' | 'WARNING';
  icon: string;
  detailText?: string;
}

const DeviceCompatibilityCheckScreen = ({ navigation, route }: any) => {
  const { theme, isDark } = useAppTheme();
  const fonts = theme.fonts as any;
  const { t, i18n } = useTranslation();

  const initialLang: VoiceLanguage =
    route?.params?.voiceLang ||
    (i18n.language === 'ta' ? 'ta' : i18n.language === 'hi' ? 'hi' : 'en');

  const [isEvaluating, setIsEvaluating] = useState(true);
  const [report, setReport] = useState<DeviceCompatibilityReport | null>(null);
  const [canProceed, setCanProceed] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(initialLang);
  const [voiceTested, setVoiceTested] = useState(false);
  const [liveFix, setLiveFix] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);

  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([
    {
      id: 'front_camera',
      title: t('front_cam_check', 'Front Camera Check'),
      description: t('front_cam_desc', 'Verifying driver cabin camera sensor'),
      status: 'CHECKING',
      icon: 'camera-outline',
    },
    {
      id: 'rear_camera',
      title: t('rear_cam_check', 'Rear Camera Check'),
      description: t('rear_cam_desc', 'Verifying forward road camera sensor'),
      status: 'PENDING',
      icon: 'videocam-outline',
    },
    {
      id: 'concurrent_recording',
      title: t('concurrent_check', 'Simultaneous Dual Camera Support'),
      description: t('concurrent_desc', 'Hardware concurrent capture validation'),
      status: 'PENDING',
      icon: 'hardware-chip-outline',
    },
    {
      id: 'gps_accuracy',
      title: t('gps_precision_check', 'Outdoor GPS Lock & Accuracy'),
      description: t('gps_precision_desc', 'Requires outdoor GPS accuracy ≤ 20m (≤ 15m ideal)'),
      status: 'PENDING',
      icon: 'navigate-circle-outline',
    },
    {
      id: 'mock_gps',
      title: t('mock_gps_check', 'Location Integrity (Anti-Spoofing)'),
      description: t('mock_gps_desc', 'Confirms real satellite GPS without mock location apps'),
      status: 'PENDING',
      icon: 'shield-checkmark-outline',
    },
    {
      id: 'motion_sensors',
      title: t('imu_sensors_check', 'Motion & Braking Sensors (IMU)'),
      description: t('imu_sensors_desc', 'Accelerometer & gyroscope for braking and turn scoring'),
      status: 'PENDING',
      icon: 'speedometer-outline',
    },
    {
      id: 'storage_check',
      title: t('storage_check', 'Internal Storage Space'),
      description: t('storage_desc', 'Requires ≥ 500 MB free space for test recordings'),
      status: 'PENDING',
      icon: 'disc-outline',
    },
    {
      id: 'battery_level',
      title: t('battery_check', 'Battery & Power Status'),
      description: t('battery_desc', 'Minimum 15% battery or connected to car charger'),
      status: 'PENDING',
      icon: 'battery-charging-outline',
    },
  ]);

  useEffect(() => {
    runDiagnostics();
    return () => {
      VoiceGuidanceService.stop();
    };
  }, []);

  const probeLiveLocation = (): Promise<{
    lat: number;
    lng: number;
    accuracy: number;
    isMocked: boolean;
  } | null> => {
    return new Promise(async (resolve) => {
      try {
        const permOk = await requestLocationPermission();
        if (!permOk) {
          resolve(null);
          return;
        }
        Geolocation.getCurrentPosition(
          (pos) => {
            resolve({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: pos.coords.accuracy ?? 99,
              isMocked: Boolean((pos as any).mocked),
            });
          },
          () => resolve(null),
          {
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 4000,
            forceRequestLocation: true,
          }
        );
      } catch {
        resolve(null);
      }
    });
  };

  const runDiagnostics = async () => {
    setIsEvaluating(true);
    try {
      const [rep, gpsFix, nativeMocked] = await Promise.all([
        DualCameraService.checkCompatibility(),
        probeLiveLocation(),
        DualCameraService.checkMockLocationStatus(),
      ]);

      setReport(rep);
      if (gpsFix) {
        setLiveFix({ lat: gpsFix.lat, lng: gpsFix.lng, accuracy: gpsFix.accuracy });
      }

      const isMocked = Boolean(gpsFix?.isMocked || nativeMocked);
      const gpsAccuracy = gpsFix?.accuracy ?? 99;
      const gpsPass = rep.location.isGpsEnabled && gpsFix !== null && gpsAccuracy <= 25;
      const gpsStatus: DiagnosticItem['status'] = !rep.location.isGpsEnabled || !gpsFix
        ? 'FAILED'
        : gpsAccuracy <= 15
        ? 'PASSED'
        : gpsAccuracy <= 25
        ? 'WARNING'
        : 'FAILED';

      const hasImu = rep.sensors.hasAccelerometer || rep.sensors.hasGyroscope;

      setDiagnostics((prev) =>
        prev.map((item) => {
          switch (item.id) {
            case 'front_camera':
              return {
                ...item,
                status: rep.camera.hasFrontCamera ? 'PASSED' : 'FAILED',
                detailText: rep.camera.hasFrontCamera ? 'Detected & Operational' : 'Sensor Not Detected',
              };
            case 'rear_camera':
              return {
                ...item,
                status: rep.camera.hasBackCamera ? 'PASSED' : 'FAILED',
                detailText: rep.camera.hasBackCamera ? 'Detected & Operational' : 'Sensor Not Detected',
              };
            case 'concurrent_recording':
              return {
                ...item,
                status: rep.camera.supportsConcurrentCamera ? 'PASSED' : 'WARNING',
                detailText: rep.camera.supportsConcurrentCamera
                  ? 'Hardware Supported'
                  : 'Concurrent ISP Unavailable (Rear Fallback Ready)',
              };
            case 'gps_accuracy':
              return {
                ...item,
                status: gpsStatus,
                detailText: !rep.location.isGpsEnabled
                  ? 'GPS Disabled'
                  : !gpsFix
                  ? 'No Outdoor Fix (Move Outside)'
                  : `${Math.round(gpsAccuracy)}m Accuracy ${gpsAccuracy <= 15 ? '(Strong)' : '(Move Outdoors)'}`,
              };
            case 'mock_gps':
              return {
                ...item,
                status: isMocked ? 'FAILED' : 'PASSED',
                detailText: isMocked
                  ? 'Mock Location Detected — Disable Spoofing App'
                  : 'Authentic Hardware GPS',
              };
            case 'motion_sensors':
              return {
                ...item,
                status: hasImu ? 'PASSED' : 'WARNING',
                detailText: rep.sensors.hasAccelerometer && rep.sensors.hasGyroscope
                  ? 'Accelerometer + Gyroscope Ready'
                  : hasImu
                  ? 'Accelerometer Active'
                  : 'IMU Unavailable (GPS Scoring Mode)',
              };
            case 'storage_check':
              return {
                ...item,
                status: rep.storage.isStorageSufficient ? 'PASSED' : 'FAILED',
                detailText: `${rep.storage.availableGB.toFixed(1)} GB Available`,
              };
            case 'battery_level':
              return {
                ...item,
                status: rep.battery.isBatterySufficient ? 'PASSED' : 'WARNING',
                detailText: `${rep.battery.batteryLevel}% ${rep.battery.isCharging ? '(Charging)' : ''}`,
              };
            default:
              return item;
          }
        })
      );

      const allCriticalPassed =
        rep.camera.hasFrontCamera &&
        rep.camera.hasBackCamera &&
        gpsPass &&
        !isMocked &&
        rep.storage.isStorageSufficient;

      setCanProceed(allCriticalPassed);
    } catch (e) {
      console.error('[DeviceCompatibility] Diagnostics error:', e);
      Alert.alert('Diagnostics Error', 'Unable to probe device hardware. Please retry.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleTestVoiceCue = () => {
    const sampleByLang: Record<VoiceLanguage, string> = {
      en: 'Voice guidance is loud and clear. Please mount your phone securely before driving.',
      ta: 'குரல் வழிகாட்டி தெளிவாக கேட்கிறது. ஓட்டுவதற்கு முன் போனை ஹோல்டரில் பொருத்தவும்.',
      hi: 'वॉयस मार्गदर्शन साफ सुनाई दे रहा है। ड्राइव करने से पहले फोन को होल्डर में लगाएं।',
    };
    VoiceGuidanceService.setLanguage(voiceLang);
    VoiceGuidanceService.speakPriority(sampleByLang[voiceLang], { language: voiceLang });
    setVoiceTested(true);
  };

  const getStatusIcon = (status: DiagnosticItem['status']) => {
    switch (status) {
      case 'PASSED':
        return <Ionicons name="checkmark-circle" size={22} color="#10B981" />;
      case 'FAILED':
        return <Ionicons name="close-circle" size={22} color="#EF4444" />;
      case 'WARNING':
        return <Ionicons name="alert-circle" size={22} color="#F59E0B" />;
      case 'CHECKING':
        return <ActivityIndicator size="small" color="#2563EB" />;
      default:
        return <Ionicons name="time-outline" size={22} color="#94A3B8" />;
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={[fonts.bold, styles.headerTitle, { color: theme.colors.text }]}>
          {t('device_diagnostics', 'Device & GPS Check')}
        </Text>
        <TouchableOpacity onPress={runDiagnostics} disabled={isEvaluating} style={styles.backBtn}>
          <Ionicons name="refresh" size={22} color={theme.colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.topInfo}>
          <Text style={[fonts.bold, styles.mainTitle, { color: theme.colors.text }]}>
            {t('preflight_title', 'Pre-Flight Hardware & GPS Check')}
          </Text>
          <Text style={[styles.mainSub, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            {t('preflight_desc', 'Verifying cameras, outdoor GPS precision, motion sensors, and voice prompts.')}
          </Text>
        </View>

        {/* VOICE AUDIO CHECK CARD */}
        <View
          style={[
            styles.voiceTestCard,
            {
              backgroundColor: isDark ? '#1E293B' : '#EFF6FF',
              borderColor: voiceTested ? '#10B981' : isDark ? '#334155' : '#BFDBFE',
            },
          ]}
        >
          <View style={styles.voiceTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={[fonts.bold, styles.cardTitle, { color: theme.colors.text }]}>
                {t('voice_audio_check', 'Hands-Free Voice Audio Check')}
              </Text>
              <Text style={[styles.cardDesc, { color: isDark ? '#94A3B8' : '#475569' }]}>
                Select language &amp; tap test so you can hear instructions clearly from the phone holder.
              </Text>
            </View>
            {voiceTested && <Ionicons name="checkmark-circle" size={22} color="#10B981" />}
          </View>

          <View style={styles.voiceControlsRow}>
            <View style={styles.langPillGroup}>
              {(['en', 'ta', 'hi'] as VoiceLanguage[]).map((lang) => (
                <TouchableOpacity
                  key={lang}
                  style={[
                    styles.langOptionBtn,
                    voiceLang === lang && styles.langOptionBtnActive,
                  ]}
                  onPress={() => {
                    setVoiceLang(lang);
                    VoiceGuidanceService.setLanguage(lang);
                  }}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      voiceLang === lang && { color: '#FFFFFF' },
                    ]}
                  >
                    {lang.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.testVoiceBtn} onPress={handleTestVoiceCue}>
              <Ionicons name="volume-high" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.testVoiceBtnText}>Play Test Cue</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* DIAGNOSTICS LIST */}
        {diagnostics.map((item) => (
          <View key={item.id} style={[styles.checkCard, { backgroundColor: theme.colors.card }]}>
            <View style={[styles.iconBox, { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' }]}>
              <Ionicons name={item.icon} size={22} color="#2563EB" />
            </View>
            <View style={styles.cardDetails}>
              <Text style={[fonts.bold, styles.cardTitle, { color: theme.colors.text }]}>
                {item.title}
              </Text>
              <Text style={[styles.cardDesc, { color: isDark ? '#94A3B8' : '#6B7280' }]}>
                {item.description}
              </Text>
              {item.detailText ? (
                <Text
                  style={[
                    styles.cardDetailText,
                    {
                      color:
                        item.status === 'PASSED'
                          ? '#10B981'
                          : item.status === 'FAILED'
                          ? '#EF4444'
                          : '#F59E0B',
                    },
                  ]}
                >
                  {item.detailText}
                </Text>
              ) : null}
            </View>
            <View style={styles.statusBox}>{getStatusIcon(item.status)}</View>
          </View>
        ))}

        {/* CONCURRENT CAMERA NOTICE IF UNSUPPORTED */}
        {report && !report.camera.supportsConcurrentCamera && (
          <View
            style={[
              styles.warningBanner,
              { backgroundColor: isDark ? '#3E2723' : '#FFFBEB', borderColor: '#F59E0B' },
            ]}
          >
            <Ionicons name="information-circle" size={24} color="#D97706" style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={[fonts.bold, { fontSize: 13, color: isDark ? '#FCD34D' : '#92400E', marginBottom: 3 }]}>
                {t('concurrent_unavailable_title', 'Concurrent Dual Camera Note')}
              </Text>
              <Text style={{ fontSize: 12, lineHeight: 18, color: isDark ? '#FDE68A' : '#78350F' }}>
                {t(
                  'concurrent_unavailable_msg',
                  'This device records Road camera first as single-stream fallback when concurrent dual cameras are unavailable in hardware.'
                )}
              </Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* BOTTOM BUTTON */}
      <View style={[styles.bottomBar, { borderTopColor: isDark ? '#334155' : '#E2E8F0' }]}>
        <TouchableOpacity
          style={[
            styles.proceedBtn,
            (!canProceed || isEvaluating) && { backgroundColor: isDark ? '#475569' : '#CBD5E1' },
          ]}
          disabled={!canProceed || isEvaluating}
          onPress={() =>
            navigation.navigate(NearbyGroundSelection_Nav, {
              supportsConcurrentCamera: report?.camera?.supportsConcurrentCamera ?? false,
              deviceModel: report?.deviceModel || 'android',
              voiceLang,
              initialLat: liveFix?.lat,
              initialLng: liveFix?.lng,
              gpsAccuracy: liveFix?.accuracy,
            })
          }
          activeOpacity={0.85}
        >
          {isEvaluating ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Text style={[fonts.bold, styles.proceedBtnText]}>
                {canProceed
                  ? t('select_empty_ground', 'Select Nearby Empty Ground')
                  : t('resolve_issues', 'Resolve GPS / Hardware Issues')}
              </Text>
              {canProceed && (
                <Ionicons name="map-outline" size={20} color="#FFFFFF" style={{ marginLeft: 8 }} />
              )}
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

export default DeviceCompatibilityCheckScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { padding: 6 },
  headerTitle: { fontSize: 18 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },
  topInfo: { marginTop: 6, marginBottom: 14 },
  mainTitle: { fontSize: 18, marginBottom: 4 },
  mainSub: { fontSize: 13, lineHeight: 18 },
  voiceTestCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  voiceTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  voiceControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  langPillGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  langOptionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(148, 163, 184, 0.2)',
  },
  langOptionBtnActive: {
    backgroundColor: '#2563EB',
  },
  langOptionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
  },
  testVoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  testVoiceBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  checkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  cardDetails: { flex: 1 },
  cardTitle: { fontSize: 14, marginBottom: 2 },
  cardDesc: { fontSize: 11.5, lineHeight: 16 },
  cardDetailText: { fontSize: 11, fontWeight: '600', marginTop: 3 },
  statusBox: { marginLeft: 8 },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
    marginBottom: 10,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
  },
  proceedBtn: {
    flexDirection: 'row',
    height: 50,
    borderRadius: 12,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  proceedBtnText: { color: '#FFFFFF', fontSize: 15.5 },
});
