import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';
import { Text } from '../../Components';
import { useResponsive } from '../../lib/scale';
import { DeviceCompatibilityCheck_Nav } from '../../Navigations/navigations';
import VoiceGuidanceService, { VoiceLanguage } from '../../services/VoiceGuidanceService';
import { ManeuverPhaseIcon, DrivingStepPhase } from '../../Components/DrivingTest/ManeuverVisuals';

const GROUND_SAFE_IMG = require('../../assets/images/drivingtest/ground_safe_zone.png');
const PHONE_HOLDER_IMG = require('../../assets/images/drivingtest/phone_holder_mount.png');
const OPTIONAL_CONES_IMG = require('../../assets/images/drivingtest/optional_traffic_cones.png');
const SAFETY_RULES_IMG = require('../../assets/images/drivingtest/safety_rules_seatbelt.png');

const STEP_PREVIEW_ITEMS: Array<{ phase: DrivingStepPhase; labelKey: string; fallback: string }> = [
  { phase: 'START_LAUNCH', labelKey: 'step_1_short', fallback: 'Start' },
  { phase: 'STRAIGHT_BRAKE', labelKey: 'step_2_short', fallback: 'Brake' },
  { phase: 'ROUND_LOOP', labelKey: 'step_3_short', fallback: 'Round' },
  { phase: 'REVERSE_PARK', labelKey: 'step_4_short', fallback: 'Reverse' },
  { phase: 'FINAL_PARK', labelKey: 'step_5_short', fallback: 'Finish' },
];

const DrivingTestIntroScreen = ({ navigation }: any) => {
  const { theme, isDark } = useAppTheme();
  const fonts = theme.fonts as any;
  const { t, i18n } = useTranslation();
  const { selectByDevice } = useResponsive();

  const initialLang: VoiceLanguage =
    i18n.language === 'ta' ? 'ta' : i18n.language === 'hi' ? 'hi' : 'en';
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(initialLang);
  const [isSpeakingGuide, setIsSpeakingGuide] = useState(false);

  // Explicit 4-part Pre-Drive Safety & Consent Checklist
  const [checks, setChecks] = useState({
    ground: false,
    holder: false,
    rules: false,
    consent: false,
  });

  useEffect(() => {
    VoiceGuidanceService.setLanguage(voiceLang);
    const unsub = VoiceGuidanceService.onQueueEmpty(() => {
      setIsSpeakingGuide(false);
    });
    return () => {
      unsub();
      VoiceGuidanceService.stop();
    };
  }, [voiceLang]);

  const allConfirmed = checks.ground && checks.holder && checks.rules && checks.consent;

  const toggleCheck = (key: keyof typeof checks) => {
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCycleVoiceLang = () => {
    const order: VoiceLanguage[] = ['en', 'ta', 'hi'];
    const next = order[(order.indexOf(voiceLang) + 1) % order.length];
    setVoiceLang(next);
    VoiceGuidanceService.setLanguage(next);
    if (isSpeakingGuide) {
      VoiceGuidanceService.stop();
      setIsSpeakingGuide(false);
    }
  };

  const handleListenFullGuide = () => {
    if (isSpeakingGuide) {
      VoiceGuidanceService.stop();
      setIsSpeakingGuide(false);
      return;
    }

    const summaryByLang: Record<VoiceLanguage, string> = {
      en: 'Welcome to the Empty Ground Driving Test. Step one: park safely inside a clear empty ground of at least 30 by 20 meters, never on public roads. Step two: lock your phone upright in a dashboard or windshield phone holder. Step three: traffic cones are optional; if unavailable, follow virtual map markers and voice guidance. Fasten your seatbelt, keep speed under 25 kilometers per hour, and follow the 5 steps: Start, Brake, Round Loop, Reverse Parking, and Final Stop.',
      ta: 'காலி மைதான ஓட்டுநர் சோதனைக்கு வரவேற்கிறோம். குறைந்தது 30க்கு 20 மீட்டர் அளவுள்ள மக்கள் இல்லாத காலி மைதானத்திற்குச் செல்லவும்; பொதுச் சாலைகளில் செய்ய வேண்டாம். டேஷ்போர்டு அல்லது விண்ட்ஷீல்ட் ஹோல்டரில் போனை நேராகப் பொருத்தவும். டிராஃபிக் கோன்கள் விருப்பமானவை மட்டுமே; கோன்கள் இல்லாவிட்டாலும் குரல் வழிகாட்டி உதவும். சீட்பெல்ட் அணிந்து 25 கி.மீ வேகத்திற்குள் 5 படிகளை முடிக்கவும்: தொடக்கம், பிரேக், வட்டப் பாதை, ரிவர்ஸ் பார்க்கிங் மற்றும் இறுதி நிறுத்தம்.',
      hi: 'खाली मैदान ड्राइविंग टेस्ट में आपका स्वागत है। कम से कम 30 बाय 20 मीटर के साफ खाली मैदान में जाएं, सार्वजनिक सड़क पर नहीं। अपने फोन को डैशबोर्ड या विंडशील्ड होल्डर में सीधा लॉक करें। ट्रैफिक कोन वैकल्पिक हैं; बिना कोन के भी ऐप और वॉयस आपको पूरा मार्गदर्शन देंगे। सीटबेल्ट लगाएं, गति 25 किमी प्रति घंटा से कम रखें और 5 चरण पूरे करें: स्टार्ट, ब्रेक, राउंड लूप, रिवर्स पार्किंग और फाइनल स्टॉप।',
    };

    VoiceGuidanceService.setLanguage(voiceLang);
    VoiceGuidanceService.speakPriority(summaryByLang[voiceLang], { language: voiceLang });
    setIsSpeakingGuide(true);
  };

  const handleProceed = () => {
    if (!allConfirmed) {
      Alert.alert(
        t('consent_required', 'Safety Pledge Required'),
        t(
          'consent_msg',
          'Please confirm all safety rules, phone holder readiness, and recording consent before continuing.'
        )
      );
      return;
    }
    VoiceGuidanceService.stop();
    navigation.navigate(DeviceCompatibilityCheck_Nav, { voiceLang });
  };

  const imageHeight = selectByDevice({ small: 145, medium: 165, large: 185 });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* HEADER */}
      <View style={styles.header}>
        {navigation.canGoBack() ? (
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
          </TouchableOpacity>
        ) : (
          <View style={styles.backBtn} />
        )}
        <Text
          style={[fonts.bold, styles.headerTitle, { color: theme.colors.text }]}
          numberOfLines={1}
        >
          {t('driving_test_title', 'Empty Ground Driving Test')}
        </Text>
        <TouchableOpacity
          style={[
            styles.langChip,
            { backgroundColor: isDark ? '#1E293B' : '#EFF6FF', borderColor: '#2563EB' },
          ]}
          onPress={handleCycleVoiceLang}
        >
          <Ionicons name="language" size={14} color="#2563EB" style={{ marginRight: 4 }} />
          <Text style={styles.langChipText}>{voiceLang.toUpperCase()}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* HERO BANNER + AUDIO LISTEN CTA */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: isDark ? '#1E293B' : '#EFF6FF',
              borderColor: isDark ? '#334155' : '#BFDBFE',
            },
          ]}
        >
          <View style={styles.heroTopRow}>
            <View style={styles.heroIconBadge}>
              <Ionicons name="car-sport" size={26} color="#2563EB" />
            </View>
            <View style={styles.heroTextCol}>
              <Text style={[fonts.bold, styles.heroTitle, { color: theme.colors.text }]}>
                {t('onboarding_stage_5', 'Stage 5: Nearby Empty Ground Test')}
              </Text>
              <Text style={[styles.heroSub, { color: isDark ? '#94A3B8' : '#475569' }]}>
                {t('driving_test_sub', '8–12 Min Safe Ground Assessment • No Traffic Roads')}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.audioGuideBtn,
              isSpeakingGuide && { backgroundColor: '#EF4444' },
            ]}
            onPress={handleListenFullGuide}
            activeOpacity={0.85}
          >
            <Ionicons
              name={isSpeakingGuide ? 'stop-circle' : 'volume-high'}
              size={18}
              color="#FFFFFF"
              style={{ marginRight: 6 }}
            />
            <Text style={[fonts.bold, styles.audioGuideBtnText]}>
              {isSpeakingGuide
                ? t('stop_audio_guide', 'Stop Audio Guide')
                : `${t('listen_instructions', 'Listen Guide')} (${voiceLang.toUpperCase()})`}
            </Text>
          </TouchableOpacity>
        </View>

        {/* GUIDE 1: NEARBY EMPTY GROUND (DO's & DON'Ts) */}
        <View style={[styles.guideCard, { backgroundColor: theme.colors.card }]}>
          <View style={styles.guideHeaderRow}>
            <View style={[styles.badgePill, { backgroundColor: '#ECFDF5' }]}>
              <Text style={[styles.badgeText, { color: '#059669' }]}>SAFE ZONE</Text>
            </View>
            <Text style={[fonts.bold, styles.guideTitle, { color: theme.colors.text }]}>
              {t('ground_guide_title', '1. Nearby Empty Ground Guide')}
            </Text>
          </View>
          <Image
            source={GROUND_SAFE_IMG}
            style={[styles.guideImage, { height: imageHeight }]}
            resizeMode="cover"
            accessibilityLabel="Safe empty open ground compared against busy public traffic street"
          />
          <Text style={[styles.guideDesc, { color: isDark ? '#CBD5E1' : '#475569' }]}>
            {t(
              'ground_guide_desc',
              'Go to a flat, open empty ground or vacant lot (at least 30m × 20m clear space). Never test on public streets, narrow lanes, or underground basements.'
            )}
          </Text>
          <View style={styles.bulletGroup}>
            <View style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color="#10B981" />
              <Text style={[styles.bulletText, { color: theme.colors.text }]}>
                Flat, dry, pedestrian-free open ground / maidan / empty parking lot
              </Text>
            </View>
            <View style={styles.bulletRow}>
              <Ionicons name="close-circle" size={16} color="#EF4444" />
              <Text style={[styles.bulletText, { color: theme.colors.text }]}>
                No public roads, traffic signals, children, pets, or slopes
              </Text>
            </View>
          </View>
        </View>

        {/* GUIDE 2: MANDATORY PHONE HOLDER */}
        <View style={[styles.guideCard, { backgroundColor: theme.colors.card }]}>
          <View style={styles.guideHeaderRow}>
            <View style={[styles.badgePill, { backgroundColor: '#FEF2F2' }]}>
              <Text style={[styles.badgeText, { color: '#DC2626' }]}>MANDATORY</Text>
            </View>
            <Text style={[fonts.bold, styles.guideTitle, { color: theme.colors.text }]}>
              {t('phone_mount_title', '2. Phone Holder Required (Mandatory)')}
            </Text>
          </View>
          <Image
            source={PHONE_HOLDER_IMG}
            style={[styles.guideImage, { height: imageHeight }]}
            resizeMode="cover"
            accessibilityLabel="Phone securely mounted upright in windshield holder showing rear road view and front cabin view"
          />
          <Text style={[styles.guideDesc, { color: isDark ? '#CBD5E1' : '#475569' }]}>
            {t(
              'phone_mount_desc',
              'Lock your phone upright in a dashboard or windshield holder. Rear camera must see clearly ahead; front camera must frame you & steering wheel. Never hold in hand.'
            )}
          </Text>
          <View style={styles.bulletGroup}>
            <View style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color="#10B981" />
              <Text style={[styles.bulletText, { color: theme.colors.text }]}>
                Clean windshield glass; avoid wiper blades blocking rear lens
              </Text>
            </View>
            <View style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color="#10B981" />
              <Text style={[styles.bulletText, { color: theme.colors.text }]}>
                Media volume 80%+ (or Bluetooth) & charger connected if battery &lt; 30%
              </Text>
            </View>
          </View>
        </View>

        {/* GUIDE 3: OPTIONAL TRAFFIC CONES */}
        <View style={[styles.guideCard, { backgroundColor: theme.colors.card }]}>
          <View style={styles.guideHeaderRow}>
            <View style={[styles.badgePill, { backgroundColor: '#FFFBEB' }]}>
              <Text style={[styles.badgeText, { color: '#D97706' }]}>
                {t('optional_cones_badge', 'OPTIONAL • NOT MANDATORY')}
              </Text>
            </View>
            <Text style={[fonts.bold, styles.guideTitle, { color: theme.colors.text }]}>
              {t('optional_cones_title', '3. Optional Traffic Cones / Markers')}
            </Text>
          </View>
          <Image
            source={OPTIONAL_CONES_IMG}
            style={[styles.guideImage, { height: imageHeight }]}
            resizeMode="cover"
            accessibilityLabel="Virtual markers on ground versus optional orange traffic cones without stones or bricks"
          />
          <Text style={[styles.guideDesc, { color: isDark ? '#CBD5E1' : '#475569' }]}>
            {t(
              'optional_cones_desc',
              'No cones? The app guides you via live ground markers and voice prompts. If you have 2–4 traffic cones or safe soft plastic bottles, place them as shown on the setup map. Never use rocks or bricks.'
            )}
          </Text>
        </View>

        {/* GUIDE 4: RULES, REGULATIONS & SAFETY */}
        <View style={[styles.guideCard, { backgroundColor: theme.colors.card }]}>
          <View style={styles.guideHeaderRow}>
            <View style={[styles.badgePill, { backgroundColor: '#EEF2FF' }]}>
              <Text style={[styles.badgeText, { color: '#4F46E5' }]}>RULES &amp; SAFETY</Text>
            </View>
            <Text style={[fonts.bold, styles.guideTitle, { color: theme.colors.text }]}>
              {t('rules_safety_title', '4. Rules, Regulations & Safety')}
            </Text>
          </View>
          <Image
            source={SAFETY_RULES_IMG}
            style={[styles.guideImage, { height: imageHeight }]}
            resizeMode="cover"
            accessibilityLabel="Driver wearing green seatbelt with two hands on steering wheel and phone hands-free in mount"
          />
          <Text style={[styles.guideDesc, { color: isDark ? '#CBD5E1' : '#475569' }]}>
            {t(
              'rules_safety_desc',
              'Fasten seatbelt, keep original DL ready, drive strictly ≤ 25 km/h inside the ground, and never touch the phone once countdown starts.'
            )}
          </Text>
          <View style={styles.bulletGroup}>
            <View style={styles.bulletRow}>
              <Ionicons name="shield-checkmark" size={16} color="#2563EB" />
              <Text style={[styles.bulletText, { color: theme.colors.text }]}>
                Ground Speed Limit: max 25 km/h (10–15 km/h inside turns &amp; reverse)
              </Text>
            </View>
            <View style={styles.bulletRow}>
              <Ionicons name="shield-checkmark" size={16} color="#2563EB" />
              <Text style={[styles.bulletText, { color: theme.colors.text }]}>
                Zero-Touch &amp; Anti-Cheat: Do not cover lenses, pick up phone, or spoof GPS
              </Text>
            </View>
          </View>
        </View>

        {/* GUIDE 5: STEP-BY-STEP FLOW PREVIEW */}
        <View style={[styles.guideCard, { backgroundColor: theme.colors.card }]}>
          <Text style={[fonts.bold, styles.guideTitle, { color: theme.colors.text, marginBottom: 10 }]}>
            {t('test_steps_preview_title', '5. Step-by-Step Maneuver Flow')}
          </Text>
          <View style={styles.stepStripRow}>
            {STEP_PREVIEW_ITEMS.map((item, idx) => (
              <React.Fragment key={item.phase}>
                <View style={styles.stepPreviewItem}>
                  <ManeuverPhaseIcon phase={item.phase} size={34} />
                  <Text style={[styles.stepPreviewLabel, { color: theme.colors.text }]}>
                    {idx + 1}. {t(item.labelKey, item.fallback)}
                  </Text>
                </View>
                {idx < STEP_PREVIEW_ITEMS.length - 1 && (
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={isDark ? '#64748B' : '#94A3B8'}
                    style={{ marginBottom: 14 }}
                  />
                )}
              </React.Fragment>
            ))}
          </View>
          <Text style={[styles.stepPreviewSub, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            Voice prompts announce each step automatically in {voiceLang === 'ta' ? 'Tamil' : voiceLang === 'hi' ? 'Hindi' : 'English'} while you drive hands-free.
          </Text>
        </View>

        {/* INTERACTIVE SAFETY & CONSENT PLEDGE */}
        <View
          style={[
            styles.consentBox,
            {
              backgroundColor: isDark ? 'rgba(30, 41, 59, 0.75)' : '#F8FAFC',
              borderColor: isDark ? '#334155' : '#CBD5E1',
            },
          ]}
        >
          <Text style={[fonts.bold, styles.pledgeHeader, { color: theme.colors.text }]}>
            {t('safety_pledge_title', 'Pre-Drive Safety & Readiness Pledge')}
          </Text>

          {(
            [
              {
                key: 'ground',
                text: t(
                  'pledge_ground',
                  'I am in (or heading to) a clear, pedestrian-free empty ground (~30m × 20m).'
                ),
              },
              {
                key: 'holder',
                text: t(
                  'pledge_holder',
                  'My phone is locked securely in a dashboard or windshield holder.'
                ),
              },
              {
                key: 'rules',
                text: t(
                  'pledge_rules',
                  'My seatbelt is fastened, speed will stay ≤ 25 km/h, and I will not touch the phone.'
                ),
              },
              {
                key: 'consent',
                text: t(
                  'consent_agreement',
                  'I consent to dual-camera video recording and GPS/motion telemetry for verification (encrypted and auto-deleted per our Data Retention Policy).'
                ),
              },
            ] as const
          ).map((item) => {
            const checked = checks[item.key];
            return (
              <TouchableOpacity
                key={item.key}
                style={styles.checkboxRow}
                activeOpacity={0.8}
                onPress={() => toggleCheck(item.key)}
              >
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={23}
                  color={checked ? '#10B981' : isDark ? '#94A3B8' : '#9CA3AF'}
                />
                <Text style={[styles.consentText, { color: theme.colors.text }]}>
                  {item.text}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* BOTTOM ACTION */}
      <View style={[styles.bottomBar, { borderTopColor: isDark ? '#334155' : '#E2E8F0' }]}>
        <TouchableOpacity
          style={[
            styles.startBtn,
            !allConfirmed && { backgroundColor: isDark ? '#475569' : '#CBD5E1' },
          ]}
          disabled={!allConfirmed}
          onPress={handleProceed}
          activeOpacity={0.85}
        >
          <Text style={[fonts.bold, styles.startBtnText]}>
            {t('proceed_to_device_check', 'Check Device & Find Ground')}
          </Text>
          <Ionicons name="arrow-forward" size={20} color="#FFFFFF" style={{ marginLeft: 8 }} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

export default DrivingTestIntroScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backBtn: { padding: 6, width: 36 },
  headerTitle: { fontSize: 17, flex: 1, textAlign: 'center' },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  langChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#2563EB',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  heroCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
    marginTop: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroIconBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  heroTextCol: { flex: 1 },
  heroTitle: { fontSize: 15, marginBottom: 2 },
  heroSub: { fontSize: 12 },
  audioGuideBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: 9,
  },
  audioGuideBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
  },
  guideCard: {
    padding: 14,
    borderRadius: 14,
    marginBottom: 14,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  guideHeaderRow: {
    marginBottom: 10,
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  guideTitle: {
    fontSize: 15,
  },
  guideImage: {
    width: '100%',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    marginBottom: 10,
  },
  guideDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  bulletGroup: {
    marginTop: 8,
    gap: 6,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  stepStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  stepPreviewItem: {
    alignItems: 'center',
    flex: 1,
  },
  stepPreviewLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 4,
    textAlign: 'center',
  },
  stepPreviewSub: {
    fontSize: 11.5,
    marginTop: 8,
    textAlign: 'center',
  },
  consentBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 4,
    marginBottom: 10,
  },
  pledgeHeader: {
    fontSize: 14,
    marginBottom: 10,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  consentText: {
    flex: 1,
    marginLeft: 10,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
  },
  startBtn: {
    flexDirection: 'row',
    height: 50,
    borderRadius: 12,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  startBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
  },
});
