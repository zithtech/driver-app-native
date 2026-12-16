import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { useAppTheme } from '../../context/ThemeContext';
import { Text } from '../../Components';
import { OnboardingFinalStatus_Nav, DrivingTestIntro_Nav } from '../../Navigations/navigations';
import {
  useCompleteDrivingTestSessionMutation,
  useUploadDrivingRecordingSegmentMutation,
  useGetDrivingRecordingUploadUrlMutation,
} from '../../service/driverApi';
import { documentApi } from '../../api/documentApi';
import DualCameraService from '../../services/DualCameraService';
import { setUser } from '../../redux/userSlice';
import { storage } from '../../service/utils/storage';
import { PENDING_DRIVING_TEST_COMPLETION_KEY, updateOnboardingGate } from '../../utils/onboardingNavigation';

const DrivingTestCompletionScreen = ({ navigation, route }: any) => {
  const { theme, isDark } = useAppTheme();
  const fonts = theme.fonts as any;
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const user = useSelector((state: any) => state.userSlice?.user);

  const [uploadProgress, setUploadProgress] = useState(5);
  const [currentStage, setCurrentStage] = useState('Finalizing camera recordings...');
  const [isFinalized, setIsFinalized] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [uploadedStatus, setUploadedStatus] = useState<{ rear: boolean; front: boolean }>({
    rear: false,
    front: false,
  });

  const [resolvedParams, setResolvedParams] = useState<any>(() => route?.params || null);

  // Preserve upload progress across retries so already-uploaded tracks aren't re-uploaded
  const uploadedTracksRef = useRef<{ rear: boolean; front: boolean }>({ rear: false, front: false });

  const [completeSession] = useCompleteDrivingTestSessionMutation();
  const [uploadSegment] = useUploadDrivingRecordingSegmentMutation();
  const [getUploadUrl] = useGetDrivingRecordingUploadUrlMutation();

  useEffect(() => {
    if (route?.params?.sessionId) {
      setResolvedParams(route.params);
      return;
    }
    storage.get(PENDING_DRIVING_TEST_COMPLETION_KEY).then((cached) => {
      if (cached) {
        setResolvedParams(cached);
      }
    });
  }, [route?.params]);

  useEffect(() => {
    if (!resolvedParams) return;
    let isCancelled = false;

    const uploadSingleCamera = async (
      sessionId: string,
      cameraType: 'REAR' | 'FRONT',
      filePath: string,
      fileSizeBytes: number,
      durationMs: number,
      progressStart: number,
      progressSpan: number
    ) => {
      setCurrentStage(
        cameraType === 'REAR'
          ? 'Uploading Rear Road camera recording...'
          : 'Uploading Front Cabin camera recording...'
      );

      const uploadRes = await getUploadUrl({
        sessionId,
        cameraType,
        segmentIndex: 1,
        contentType: 'video/mp4',
      }).unwrap();

      if (!uploadRes?.uploadUrl || !uploadRes?.s3Key) {
        throw new Error(`Failed to obtain S3 upload URL for ${cameraType} camera`);
      }

      await documentApi.uploadToS3(
        uploadRes.uploadUrl,
        filePath,
        'video/mp4',
        (progress) => {
          if (!isCancelled) {
            setUploadProgress(Math.round(progressStart + progress * progressSpan));
          }
        }
      );

      await uploadSegment({
        sessionId,
        cameraType,
        segmentIndex: 1,
        durationMs: Math.max(1000, Math.round(durationMs)),
        fileSizeBytes: fileSizeBytes || 0,
        s3Key: uploadRes.s3Key,
      }).unwrap();

      await DualCameraService.deleteLocalRecordingFile(filePath);
    };

    const runSubmission = async () => {
      setUploadError(null);
      const activeSessionId = resolvedParams?.sessionId;
      const activeDriverId = resolvedParams?.driverId || 'test_driver';
      const elapsedSec = Math.max(1, Number(resolvedParams?.elapsedSeconds || 60));
      const durationMs = Number(resolvedParams?.recordingDurationMs || elapsedSec * 1000);

      const rearVideoPath: string | null = resolvedParams?.rearVideoPath || null;
      const rearFileSizeBytes: number = Number(resolvedParams?.rearFileSizeBytes || 0);
      const frontVideoPath: string | null = resolvedParams?.frontVideoPath || resolvedParams?.recordedVideoPath || null;
      const frontFileSizeBytes: number = Number(resolvedParams?.frontFileSizeBytes || 0);

      try {
        if (activeSessionId) {
          // Stage 1: Upload Rear Road camera MP4 if recorded and not yet uploaded
          if (rearVideoPath && !uploadedTracksRef.current.rear) {
            setUploadProgress(10);
            await uploadSingleCamera(
              activeSessionId,
              'REAR',
              rearVideoPath,
              rearFileSizeBytes,
              durationMs,
              10,
              35
            );
            uploadedTracksRef.current.rear = true;
            if (!isCancelled) {
              setUploadedStatus((prev) => ({ ...prev, rear: true }));
            }
          } else if (rearVideoPath && uploadedTracksRef.current.rear) {
            setUploadProgress(45);
          }

          // Stage 2: Upload Front Cabin camera MP4 if recorded and not yet uploaded
          if (frontVideoPath && !uploadedTracksRef.current.front) {
            setUploadProgress(45);
            await uploadSingleCamera(
              activeSessionId,
              'FRONT',
              frontVideoPath,
              frontFileSizeBytes,
              durationMs,
              45,
              35
            );
            uploadedTracksRef.current.front = true;
            if (!isCancelled) {
              setUploadedStatus((prev) => ({ ...prev, front: true }));
            }
          } else if (frontVideoPath && uploadedTracksRef.current.front) {
            setUploadProgress(80);
          }

          // Stage 2.5: In DEV builds only, allow emulator testing without physical camera MP4 files;
          // in production builds, require at least one recorded camera stream.
          if (!rearVideoPath && !frontVideoPath && !uploadedTracksRef.current.rear && !uploadedTracksRef.current.front) {
            if (!__DEV__) {
              throw new Error(
                'No driving video recording was captured. Please verify camera permissions and retake the test.'
              );
            }
            setUploadProgress(50);
            setCurrentStage('Registering test drive video streams (Dev)...');
            try {
              await uploadSegment({
                sessionId: activeSessionId,
                cameraType: 'REAR',
                segmentIndex: 1,
                durationMs: durationMs,
                fileSizeBytes: 1024 * 1024 * 2,
                s3Key: `driving-tests/${activeSessionId}/rear_segment_0001.mp4`,
              }).unwrap();

              await uploadSegment({
                sessionId: activeSessionId,
                cameraType: 'FRONT',
                segmentIndex: 1,
                durationMs: durationMs,
                fileSizeBytes: 1024 * 1024 * 2,
                s3Key: `driving-tests/${activeSessionId}/front_segment_0001.mp4`,
              }).unwrap();
              uploadedTracksRef.current.rear = true;
              uploadedTracksRef.current.front = true;
              if (!isCancelled) {
                setUploadedStatus({ rear: true, front: true });
              }
            } catch (simErr) {
              console.warn('[DrivingTestCompletion] Sim segment registration warning:', simErr);
            }
          }
        }

        if (isCancelled) return;

        // Stage 3: Finalize assessment score on backend
        setUploadProgress(88);
        setCurrentStage('Verifying GPS & motion telemetry & generating Drive Score...');

        const realDistanceMeters = Math.max(
          0,
          Math.round(Number(resolvedParams?.totalDistanceMeters || 0))
        );
        const isDevOfflineBypass = Boolean(__DEV__ && resolvedParams?.isLocalDevBypass);

        let finalScore: number;
        let finalVerdict: string;
        let finalBreakdown: any;

        if (isDevOfflineBypass) {
          finalScore = 88;
          finalVerdict = 'RECOMMENDED_PASS';
          finalBreakdown = {
            braking: 14,
            acceleration: 9,
            turning: 13,
            speed: 14,
            groundSafety: 14,
            parking: 13,
            stepCompliance: 11,
          };
        } else {
          if (!activeSessionId) {
            throw new Error('Missing active driving test session ID. Please retry or restart the test.');
          }

          const res = await completeSession({
            sessionId: activeSessionId,
            driverId: activeDriverId,
            totalDurationSeconds: elapsedSec,
            totalDistanceMeters: realDistanceMeters,
            checkpointsCompleted: resolvedParams?.checkpointsCompleted || [],
            eventsSummary: resolvedParams?.events || [],
            testMode: 'EMPTY_GROUND',
            conesUsed: Boolean(resolvedParams?.conesUsed),
            groundMetadata: resolvedParams?.groundMetadata || null,
          }).unwrap();

          if (typeof res?.driveScore !== 'number') {
            throw new Error('Server did not return a valid driving score. Please retry submission.');
          }

          finalScore = res.driveScore;
          finalVerdict = res.autoVerdict || (finalScore >= 80 ? 'RECOMMENDED_PASS' : finalScore >= 60 ? 'MANUAL_REVIEW' : 'RETEST_REQUIRED');
          finalBreakdown = res.scoreBreakdown || {};
        }

        if (isCancelled) return;

        setUploadProgress(100);
        setCurrentStage('Driving test recordings & telemetry uploaded!');
        setIsFinalized(true);

        await storage.set('LAST_DRIVING_TEST_RESULT', {
          sessionId: activeSessionId,
          score: finalScore,
          verdict: finalVerdict,
          breakdown: finalBreakdown,
          timestamp: Date.now(),
        });
        await storage.remove('ACTIVE_DRIVING_TEST_SESSION');
        await storage.remove(PENDING_DRIVING_TEST_COMPLETION_KEY);

        // Persist driving test completion to local gate
        const dId = activeDriverId || route?.params?.driverId || user?.driverId || '';
        if (dId) {
          updateOnboardingGate(dId, { drivingTestCompleted: true });
        }

        const nextStatus =
          finalVerdict === 'RETEST_REQUIRED'
            ? 'DRIVING_TEST_RETEST_REQUIRED'
            : 'DRIVING_TEST_PENDING_APPROVAL';

        setTimeout(() => {
          if (!isCancelled) {
            dispatch(setUser({ onboarding_status: nextStatus }));
            navigation.replace(OnboardingFinalStatus_Nav, {
              sessionId: activeSessionId,
              score: finalScore,
              verdict: finalVerdict,
              breakdown: finalBreakdown,
            });
          }
        }, 900);
      } catch (err: any) {
        console.error('[DrivingTestCompletion] Upload / completion error:', err);
        if (!isCancelled) {
          setUploadError(
            err?.data?.message ||
              err?.message ||
              'Failed to upload recorded driving test video. Check internet connection and retry.'
          );
          setCurrentStage('Video upload paused — please retry');
        }
      }
    };

    runSubmission();

    return () => {
      isCancelled = true;
    };
  }, [navigation, resolvedParams, retryCount]);

  const hasRear = Boolean(resolvedParams?.rearVideoPath);
  const hasFront = Boolean(resolvedParams?.frontVideoPath || resolvedParams?.recordedVideoPath);

  const handleRestartAfterMissingVideo = async () => {
    await storage.remove(PENDING_DRIVING_TEST_COMPLETION_KEY);
    await storage.remove('ACTIVE_DRIVING_TEST_SESSION');
    dispatch(setUser({ onboarding_status: 'DRIVING_TEST_INTRO' }));
    navigation.reset({
      index: 0,
      routes: [{ name: DrivingTestIntro_Nav }],
    });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        {/* ANIMATED ICON */}
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: uploadError
                ? '#FEF2F2'
                : isFinalized
                ? '#ECFDF5'
                : '#EFF6FF',
            },
          ]}
        >
          <Ionicons
            name={uploadError ? 'cloud-offline' : isFinalized ? 'checkmark-circle' : 'cloud-upload'}
            size={56}
            color={uploadError ? '#EF4444' : isFinalized ? '#10B981' : '#2563EB'}
          />
        </View>

        <Text style={[fonts.bold, styles.title, { color: theme.colors.text }]}>
          {uploadError
            ? t('upload_failed', 'Video Upload Interrupted')
            : isFinalized
            ? t('test_submitted', 'Test Submitted Successfully!')
            : t('syncing_test_data', 'Uploading Assessment Video')}
        </Text>

        <Text style={[styles.subtitle, { color: uploadError ? '#EF4444' : isDark ? '#94A3B8' : '#64748B' }]}>
          {uploadError || currentStage}
        </Text>

        {/* PROGRESS BAR */}
        <View style={styles.progressContainer}>
          <View style={[styles.progressTrack, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${uploadProgress}%`, backgroundColor: uploadError ? '#EF4444' : '#2563EB' },
              ]}
            />
          </View>
          <Text style={[styles.progressPct, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            {uploadProgress}%
          </Text>
        </View>

        {/* AUDIT CHECKLIST PILLS */}
        <View style={styles.auditPillsBox}>
          <View style={styles.auditRow}>
            <Ionicons
              name={uploadedStatus.rear ? 'checkmark-circle' : hasRear ? 'videocam' : 'close-circle-outline'}
              size={16}
              color={uploadedStatus.rear ? '#10B981' : hasRear ? '#2563EB' : '#94A3B8'}
              style={{ marginRight: 8 }}
            />
            <Text style={[styles.auditText, { color: theme.colors.text }]}>
              {hasRear
                ? uploadedStatus.rear
                  ? 'Rear Road Camera Video Uploaded'
                  : 'Rear Road Camera Video Ready'
                : 'Rear Road Camera Not Captured'}
            </Text>
          </View>
          <View style={styles.auditRow}>
            <Ionicons
              name={uploadedStatus.front ? 'checkmark-circle' : hasFront ? 'videocam' : 'close-circle-outline'}
              size={16}
              color={uploadedStatus.front ? '#10B981' : hasFront ? '#2563EB' : '#94A3B8'}
              style={{ marginRight: 8 }}
            />
            <Text style={[styles.auditText, { color: theme.colors.text }]}>
              {hasFront
                ? uploadedStatus.front
                  ? 'Front Cabin Camera Video Uploaded'
                  : 'Front Cabin Camera Video Ready'
                : 'Front Cabin Camera Not Captured'}
            </Text>
          </View>
          <View style={styles.auditRow}>
            <Ionicons name="location" size={16} color="#10B981" style={{ marginRight: 8 }} />
            <Text style={[styles.auditText, { color: theme.colors.text }]}>GPS Telemetry Synchronized</Text>
          </View>
        </View>

        {uploadError ? (
          <View style={{ width: '100%', alignItems: 'center' }}>
            {(hasRear || hasFront || __DEV__) && (
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => setRetryCount((c) => c + 1)}
                activeOpacity={0.85}
              >
                <Ionicons name="refresh" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={[fonts.bold, styles.retryBtnText]}>Retry Video Upload</Text>
              </TouchableOpacity>
            )}
            {!hasRear && !hasFront && (
              <TouchableOpacity
                style={[styles.retryBtn, { backgroundColor: '#10B981', marginTop: 12 }]}
                onPress={handleRestartAfterMissingVideo}
                activeOpacity={0.85}
              >
                <Ionicons name="car-sport" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={[fonts.bold, styles.retryBtnText]}>Retake Driving Test</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <ActivityIndicator size="small" color="#2563EB" style={{ marginTop: 20 }} />
        )}
      </View>
    </SafeAreaView>
  );
};

export default DrivingTestCompletionScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 28,
  },
  progressContainer: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 24,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#2563EB',
    borderRadius: 4,
  },
  progressPct: {
    fontSize: 12,
    fontWeight: '700',
  },
  auditPillsBox: {
    width: '100%',
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(156, 163, 175, 0.08)',
  },
  auditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  auditText: {
    fontSize: 12.5,
  },
  retryBtn: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 24,
    height: 46,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
});
