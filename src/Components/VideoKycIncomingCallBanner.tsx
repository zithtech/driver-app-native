import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  StyleSheet,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import Ionicons from 'react-native-vector-icons/Ionicons';
import SoundPlayer from 'react-native-sound-player';
import { Text } from './index';
import { RootState } from '../redux/store';
import { setUser } from '../redux/userSlice';
import {
  useAcceptIncomingVideoKycMutation,
  useDeclineIncomingVideoKycMutation,
  useLazyGetVideoKycStatusQuery,
} from '../service/driverApi';
import socketService from '../service/socketService';
import { globalEmitter, EVENTS } from '../utils/EventEmitter';
import {
  cancelIncomingVideoKycCallNotification,
  consumeInitialKycCall,
  type IncomingVideoKycPayload,
} from '../services/notificationService';
import notifee from '@notifee/react-native';
import { goToSettings, requestVideoKycPermissions } from '../utils/permissionUtils';
import { navigate, navigationRef } from '../Navigations/navigationRef';
import { VideoKYCCall_Nav } from '../Navigations/navigations';
import { useToast } from '../context/ToastContext';

const DEFAULT_TIMEOUT_SEC = 45;

const VideoKycIncomingCallBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch();
  const { showToast } = useToast();

  const driverId = useSelector((state: RootState) => state.userSlice.user?.driverId);
  const accessToken = useSelector((state: RootState) => state.userSlice.user?.accessToken);
  const isVibrationEnabled = useSelector(
    (state: RootState) => state.userSlice.user?.isVibrationEnabled ?? true,
  );

  const [acceptCall] = useAcceptIncomingVideoKycMutation();
  const [declineCall] = useDeclineIncomingVideoKycMutation();
  const [fetchKycStatus] = useLazyGetVideoKycStatusQuery();

  const [incomingCall, setIncomingCall] = useState<IncomingVideoKycPayload | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(DEFAULT_TIMEOUT_SEC);
  const [isAccepting, setIsAccepting] = useState<boolean>(false);

  const slideAnim = useRef(new Animated.Value(-220)).current;
  const activeSessionIdRef = useRef<string | null>(null);

  const stopRinging = useCallback(() => {
    try {
      SoundPlayer.stop();
    } catch {
      // ignore
    }
    try {
      Vibration.cancel();
    } catch {
      // ignore
    }
  }, []);

  const startRinging = useCallback(() => {
    try {
      SoundPlayer.setVolume(1.0);
      SoundPlayer.playSoundFile('incoming', 'mp3');
      SoundPlayer.setNumberOfLoops(-1);
    } catch (e) {
      console.warn('[VideoKycBanner] SoundPlayer start error:', e);
    }
    if (isVibrationEnabled) {
      try {
        Vibration.vibrate([400, 600, 400], true);
      } catch {
        // ignore
      }
    }
  }, [isVibrationEnabled]);

  const dismissBanner = useCallback(() => {
    stopRinging();
    if (activeSessionIdRef.current) {
      cancelIncomingVideoKycCallNotification(activeSessionIdRef.current);
    }
    activeSessionIdRef.current = null;
    Animated.timing(slideAnim, {
      toValue: -220,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      setIncomingCall(null);
      setIsAccepting(false);
    });
  }, [slideAnim, stopRinging]);

  const handleAccept = useCallback(
    async (callOverride?: IncomingVideoKycPayload) => {
      const targetCall = callOverride || incomingCall;
      if (!targetCall?.sessionId || isAccepting) return;

      setIsAccepting(true);
      stopRinging();
      await cancelIncomingVideoKycCallNotification(targetCall.sessionId);

      const perms = await requestVideoKycPermissions();
      if (!perms.allGranted) {
        setIsAccepting(false);
        Alert.alert(
          'Permissions Required',
          'Camera and microphone permissions are required to join the Video KYC verification call.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => goToSettings() },
          ],
        );
        return;
      }

      try {
        let sessionCredentials = {
          sessionId: targetCall.sessionId,
          channelName: targetCall.channelName,
          token: targetCall.token,
          uid: typeof targetCall.uid === 'number' ? targetCall.uid : Number(targetCall.uid) || 0,
          adminName: targetCall.adminName || 'Verification Officer',
        };

        if (driverId) {
          const res = await acceptCall({
            sessionId: targetCall.sessionId,
            driverId,
          }).unwrap();
          const data = res?.data || res;
          if (data?.channelName && data?.token) {
            sessionCredentials = {
              sessionId: data.sessionId || targetCall.sessionId,
              channelName: data.channelName,
              token: data.token,
              uid: typeof data.uid === 'number' ? data.uid : 0,
              adminName: data.adminName || sessionCredentials.adminName,
            };
          }
        }

        dispatch(setUser({ onboarding_status: 'VIDEO_KYC_IN_PROGRESS' }));
        activeSessionIdRef.current = null;
        setIncomingCall(null);
        setIsAccepting(false);

        const navigateToCall = () => {
          if (navigationRef.isReady()) {
            navigate(VideoKYCCall_Nav, sessionCredentials);
            return;
          }
          let attempts = 0;
          const retryNav = setInterval(() => {
            attempts += 1;
            if (navigationRef.isReady()) {
              clearInterval(retryNav);
              navigate(VideoKYCCall_Nav, sessionCredentials);
            } else if (attempts >= 40) {
              clearInterval(retryNav);
            }
          }, 150);
        };
        navigateToCall();
      } catch (err: any) {
        setIsAccepting(false);
        showToast({
          message: err?.data?.message || err?.message || 'Call is no longer active.',
          type: 'error',
        });
        dismissBanner();
      }
    },
    [incomingCall, isAccepting, stopRinging, driverId, acceptCall, dispatch, showToast, dismissBanner],
  );

  const handleDecline = useCallback(async () => {
    const target = incomingCall;
    dismissBanner();
    if (target?.sessionId && driverId) {
      try {
        await declineCall({
          sessionId: target.sessionId,
          driverId,
          reason: 'Driver declined the incoming Video KYC call.',
        }).unwrap();
      } catch {
        // ignore network errors on decline
      }
    }
  }, [incomingCall, dismissBanner, driverId, declineCall]);

  const showIncomingCall = useCallback(
    (rawPayload: any) => {
      if (!rawPayload?.sessionId) return;
      const payload: IncomingVideoKycPayload = {
        sessionId: String(rawPayload.sessionId),
        driverId: rawPayload.driverId ? String(rawPayload.driverId) : driverId,
        channelName: String(rawPayload.channelName || ''),
        token: String(rawPayload.token || ''),
        uid: rawPayload.uid !== undefined ? Number(rawPayload.uid) : 0,
        adminName: rawPayload.adminName ? String(rawPayload.adminName) : 'T2Drive Verification Officer',
        callerName: rawPayload.callerName ? String(rawPayload.callerName) : 'T2Drive Video KYC',
        timeoutSeconds: rawPayload.timeoutSeconds,
        expiresAt: rawPayload.expiresAt ? String(rawPayload.expiresAt) : undefined,
        autoAccept: Boolean(rawPayload.autoAccept),
      };

      if (payload.autoAccept) {
        handleAccept(payload);
        return;
      }

      if (activeSessionIdRef.current === payload.sessionId) return;

      activeSessionIdRef.current = payload.sessionId;
      let initialRemaining = Number(payload.timeoutSeconds || DEFAULT_TIMEOUT_SEC);
      if (payload.expiresAt) {
        const diffSec = Math.floor((Date.parse(payload.expiresAt) - Date.now()) / 1000);
        if (!Number.isNaN(diffSec) && diffSec > 0) {
          initialRemaining = diffSec;
        }
      }

      setRemainingSec(Math.max(1, initialRemaining));
      setIsAccepting(false);
      setIncomingCall(payload);
      startRinging();

      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 65,
        friction: 10,
        useNativeDriver: true,
      }).start();
    },
    [driverId, handleAccept, slideAnim, startRinging],
  );

  // Check cold-start notification payload once driver is authenticated
  useEffect(() => {
    if (!driverId || !accessToken) return;
    const initial = consumeInitialKycCall();
    if (initial?.sessionId) {
      showIncomingCall(initial);
      return;
    }

    // Fallback check in case component mounted before early-capture promise settled
    // or driver opened the app manually while an outbound call is RINGING
    notifee
      .getInitialNotification()
      .then((notifInitial) => {
        const nData = notifInitial?.notification?.data as Record<string, any> | undefined;
        if (
          nData &&
          String(nData.type || '').toUpperCase() === 'VIDEO_KYC_INCOMING_CALL' &&
          nData.sessionId
        ) {
          showIncomingCall({
            ...nData,
            autoAccept: notifInitial?.pressAction?.id === 'kyc_accept',
          });
          return;
        }

        fetchKycStatus({ driverId })
          .unwrap()
          .then((res) => {
            const data = res?.data || res;
            if (data?.status === 'RINGING' && data?.sessionId && data?.token && data?.channelName) {
              showIncomingCall(data);
            }
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, [driverId, accessToken, showIncomingCall, fetchKycStatus]);

  // Listen to Socket.IO and FCM/Notifee global emitter events
  useEffect(() => {
    if (!driverId || !accessToken) return;

    const onSocketIncoming = (data: any) => showIncomingCall(data);
    const onEmitterIncoming = (data: any) => showIncomingCall(data);

    const onCallEnded = (data?: any) => {
      const endedSid = data?.sessionId ? String(data.sessionId) : null;
      if (!endedSid || endedSid === activeSessionIdRef.current) {
        dismissBanner();
      }
    };

    socketService.on('DRIVER_INCOMING_VIDEO_KYC', onSocketIncoming);
    socketService.on('VIDEO_KYC_CALL_CANCELLED', onCallEnded);
    socketService.on('KYC_ADMIN_DISCONNECTED', onCallEnded);
    const unsubIncoming = globalEmitter.on(EVENTS.VIDEO_KYC_INCOMING_CALL, onEmitterIncoming);
    const unsubEnded = globalEmitter.on(EVENTS.VIDEO_KYC_CALL_ENDED, onCallEnded);

    return () => {
      socketService.off('DRIVER_INCOMING_VIDEO_KYC', onSocketIncoming);
      socketService.off('VIDEO_KYC_CALL_CANCELLED', onCallEnded);
      socketService.off('KYC_ADMIN_DISCONNECTED', onCallEnded);
      unsubIncoming();
      unsubEnded();
      stopRinging();
    };
  }, [driverId, accessToken, showIncomingCall, dismissBanner, stopRinging]);

  // Countdown timer while banner is ringing
  useEffect(() => {
    if (!incomingCall) return;
    const interval = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          dismissBanner();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [incomingCall, dismissBanner]);

  if (!incomingCall) return null;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top + 8, 16),
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <View style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.badge}>
            <View style={styles.pulseDot} />
            <Text style={styles.badgeText}>INCOMING VIDEO KYC CALL</Text>
          </View>
          <View style={styles.timerPill}>
            <Ionicons name="time-outline" size={12} color="#FDE68A" />
            <Text style={styles.timerText}>{remainingSec}s</Text>
          </View>
        </View>

        <View style={styles.callerRow}>
          <View style={styles.avatarCircle}>
            <Ionicons name="videocam" size={24} color="#FFFFFF" />
          </View>
          <View style={styles.callerInfo}>
            <Text style={styles.callerName} numberOfLines={1}>
              {incomingCall.adminName || 'T2Drive Verification Officer'}
            </Text>
            <Text style={styles.callerSubtitle} numberOfLines={2}>
              Tap Accept to start live document &amp; face verification
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.declineBtn]}
            onPress={handleDecline}
            disabled={isAccepting}
            activeOpacity={0.85}
          >
            <Ionicons name="close-circle" size={20} color="#FFFFFF" />
            <Text style={styles.actionText}>Decline</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.acceptBtn]}
            onPress={() => handleAccept()}
            disabled={isAccepting}
            activeOpacity={0.85}
          >
            {isAccepting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="videocam" size={20} color="#FFFFFF" />
            )}
            <Text style={styles.actionText}>
              {isAccepting ? 'Connecting...' : 'Accept Call'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 9999,
    elevation: 24,
  },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#10B981',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  badgeText: {
    color: '#6EE7B7',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  timerText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
  },
  callerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callerInfo: {
    flex: 1,
  },
  callerName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  callerSubtitle: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  declineBtn: {
    backgroundColor: '#DC2626',
  },
  acceptBtn: {
    backgroundColor: '#10B981',
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});

export default VideoKycIncomingCallBanner;
