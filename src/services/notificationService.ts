/**
 * Firebase Cloud Messaging — Notification Service (Production-Ready)
 *
 * Handles:
 *  • Requesting notification permission (Android 13+)
 *  • Retrieving the device FCM token
 *  • Foreground notification display via Notifee
 *  • Background / Quit-state notification handling
 *  • Token refresh listener
 *  • Cold-start notification caching for useRideFeed recovery
 *  • Deduplication: No duplicate system notifications for ride events
 */

import {
    FirebaseMessagingTypes,
    getMessaging,
    getToken,
    onMessage,
    requestPermission,
    setBackgroundMessageHandler,
    onTokenRefresh as firebaseOnTokenRefresh,
    onNotificationOpenedApp,
    getInitialNotification,
    AuthorizationStatus,
} from '@react-native-firebase/messaging';
import notifee, {
    AndroidCategory,
    AndroidImportance,
    EventType,
} from '@notifee/react-native';
import { globalEmitter, EVENTS } from '../utils/EventEmitter';
import { displayCustomNotification, isRideNotificationRejected } from './CustomNotificationService';
import { Platform } from 'react-native';
import { API_URL } from '../constant/config';
import { storage } from '../service/utils/storage';

/* ================================================================
   CONSTANTS
   ================================================================ */

const CHANNEL_ID = 'ride_requests';
const GENERAL_CHANNEL_ID = 'general';
const VIDEO_KYC_CALL_CHANNEL_ID = 'video_kyc_calls_v2';

export interface IncomingVideoKycPayload {
    sessionId: string;
    driverId?: string;
    channelName: string;
    token: string;
    uid?: number | string;
    adminName?: string;
    callerName?: string;
    timeoutSeconds?: number | string;
    expiresAt?: string;
    autoAccept?: boolean;
}

let cachedInitialKycCall: IncomingVideoKycPayload | null = null;

export function consumeInitialKycCall(): IncomingVideoKycPayload | null {
    const call = cachedInitialKycCall;
    cachedInitialKycCall = null;
    return call;
}

/** Notification types that represent ride-related events (handled by in-app UI) */
const RIDE_NOTIFICATION_TYPES = new Set([
    'RIDE_REQUEST',
    'NEW_RIDE_REQUEST',
    'ASSIGNED_RIDE',
    'TRIP_ASSIGNED',
    'ACTIVE_TRIP_WAKEUP',
]);

/** Notification types that represent trip cancellations */
const CANCELLATION_TYPES = new Set([
    'RIDER_CANCELLED',
    'TRIP_CANCELLED',
    'SCHEDULED_RIDE_CANCELLED',
    'CANCEL_RIDE',
    'MID_CANCELLED',
    'RIDE_CANCELLED',
    'BOOKING_CANCELLED',
]);

/* ================================================================
   COLD-START CACHE
   Stores the initial notification that launched the app so hooks
   can consume it even if they mount after the notification is read.
   ================================================================ */

let cachedInitialNotification: FirebaseMessagingTypes.RemoteMessage | null = null;

/**
 * 📦 Consume the cached initial notification (one-time read).
 * Used by useRideFeed to recover ride state after a cold start.
 */
export function consumeInitialNotification() {
    const msg = cachedInitialNotification;
    cachedInitialNotification = null;
    return msg;
}

/* ================================================================
   HELPERS
   ================================================================ */

/** Normalize the notification type to uppercase for consistent matching */
function getNotificationType(data?: Record<string, string>): string {
    return (data?.type || data?.status || '').toString().toUpperCase();
}

/** Check if a notification data represents a valid ride event (must have type AND tripId) */
function isValidRideNotification(data?: Record<string, string>): boolean {
    const type = getNotificationType(data);
    const hasType = RIDE_NOTIFICATION_TYPES.has(type) || type === 'ASSIGNED_RIDE';
    const hasId = !!(data?.trip_id || data?.id || data?.tripId || data?.bookingId);
    return hasType && hasId;
}

/** 🎨 Format notification text for better UX (add emojis, fix raw string reasons) */
function formatNotificationText(title: string, body: string, type: string): { title: string; body: string } {
    let formattedTitle = title;
    let formattedBody = body;

    // Handle Cancellations: Make raw strings like "PERSONAL_EMERGENCY" readable
    if (CANCELLATION_TYPES.has(type) || title.toLowerCase().includes('cancelled')) {
        if (formattedBody.includes('Reason:')) {
            formattedBody = formattedBody.replace(/Reason:\s*([A-Z_]+)/g, (match, p1) => {
                const readableReason = p1.replace(/_/g, ' ').toLowerCase();
                return `Reason: ${readableReason.charAt(0).toUpperCase() + readableReason.slice(1)}`;
            });
        }
    }

    // Handle Ride Completion: Add emojis and motivating words
    if (type === 'RIDE_COMPLETED' || title.toLowerCase().includes('ride completed')) {
        formattedTitle = '🎉 Ride Completed! 🎊';
        if (!formattedBody.includes('Awesome job')) {
            formattedBody = `Awesome job! 🌟 ${formattedBody} 💸`;
        }
    }

    return { title: formattedTitle, body: formattedBody };
}

/* ================================================================
   CHANNEL — Android requires a notification channel (8.0+)
   ================================================================ */

async function ensureChannel(): Promise<string> {
    return await notifee.createChannel({
        id: CHANNEL_ID,
        name: 'Ride Requests',
        importance: AndroidImportance.HIGH,
        sound: 'default',
        vibration: true,
    });
}

async function ensureGeneralChannel(): Promise<string> {
    return await notifee.createChannel({
        id: GENERAL_CHANNEL_ID,
        name: 'General Alerts',
        importance: AndroidImportance.HIGH,
        sound: 'default',
        vibration: true,
    });
}

async function ensureScheduledChannel(): Promise<string> {
    return await notifee.createChannel({
        id: 'scheduled_alerts_v2',
        name: 'Scheduled Ride Alerts',
        importance: AndroidImportance.HIGH,
        sound: 'sound_3',
        vibration: true,
    });
}

async function ensureVideoKycCallChannel(): Promise<string> {
    if (Platform.OS === 'ios') {
        await notifee.setNotificationCategories([
            {
                id: 'video_kyc_call',
                actions: [
                    { id: 'kyc_accept', title: 'Accept', foreground: true },
                    { id: 'kyc_decline', title: 'Decline', destructive: true },
                ],
            },
        ]);
    }
    return await notifee.createChannel({
        id: VIDEO_KYC_CALL_CHANNEL_ID,
        name: 'Video KYC Calls',
        importance: AndroidImportance.HIGH,
        sound: 'incoming',
        vibration: true,
        bypassDnd: true,
    });
}

export async function cancelIncomingVideoKycCallNotification(sessionId?: string): Promise<void> {
    if (!sessionId) return;
    try {
        await notifee.cancelNotification(`kyc_call_${sessionId}`);
    } catch {
        // ignore
    }
}

async function declineIncomingKycCallHeadless(sessionId?: string, driverId?: string): Promise<void> {
    if (!sessionId || !API_URL) return;
    try {
        const token = await storage.getAccessToken();
        const base = API_URL.replace(/\/$/, '');
        await fetch(`${base}/api/kyc/video/driver-decline/${sessionId}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
                driverId,
                reason: 'Declined from notification',
            }),
        });
    } catch (err) {
        console.warn('[notificationService] Headless KYC decline failed:', err);
    }
}

async function displayIncomingVideoKycCallNotification(
    rawData?: Record<string, any>,
): Promise<void> {
    const sessionId = String(rawData?.sessionId || '');
    if (!sessionId) return;

    const channelId = await ensureVideoKycCallChannel();
    const title = String(rawData?.callerName || rawData?.title || 'Incoming Video KYC Call');
    const body = String(
        rawData?.body || 'T2Drive Admin is calling to verify your documents. Tap to answer.',
    );

    const safeData: Record<string, string> = {};
    if (rawData) {
        Object.entries(rawData).forEach(([k, v]) => {
            if (v !== undefined && v !== null) {
                safeData[k] = String(v);
            }
        });
    }

    await notifee.displayNotification({
        id: `kyc_call_${sessionId}`,
        title,
        body,
        data: safeData,
        android: {
            channelId,
            importance: AndroidImportance.HIGH,
            category: AndroidCategory.CALL,
            smallIcon: 'ic_launcher',
            ongoing: true,
            autoCancel: false,
            timeoutAfter: Number(rawData?.timeoutSeconds || 45) * 1000,
            loopSound: true,
            sound: 'incoming',
            vibrationPattern: [300, 600, 300, 600],
            pressAction: { id: 'default', launchActivity: 'default' },
            fullScreenAction: { id: 'default', launchActivity: 'default' },
            actions: [
                {
                    title: 'Accept',
                    pressAction: { id: 'kyc_accept', launchActivity: 'default' },
                },
                {
                    title: 'Decline',
                    pressAction: { id: 'kyc_decline' },
                },
            ],
        },
        ios: {
            sound: 'default',
            categoryId: 'video_kyc_call',
            interruptionLevel: 'timeSensitive',
            foregroundPresentationOptions: {
                badge: true,
                sound: true,
                banner: true,
            },
        },
    });
}

/* ================================================================
   REQUEST PERMISSION
   ================================================================ */

export async function requestNotificationPermission(): Promise<boolean> {
    const authStatus = await requestPermission(getMessaging());

    const enabled =
        authStatus === AuthorizationStatus.AUTHORIZED ||
        authStatus === AuthorizationStatus.PROVISIONAL;

    if (enabled) {
        console.log('✅ Notification permission granted');
    } else {
        console.log('❌ Notification permission denied');
    }

    return enabled;
}

/* ================================================================
   GET FCM TOKEN
   ================================================================ */

export async function getFCMToken(): Promise<string | null> {
    try {
        const token = await getToken(getMessaging());
        if (__DEV__) {
            console.log('🔑 FCM TOKEN:', token);
            try {
                const { store } = require('../redux/store');
                console.log('--- DEBUG INFO ---');
                console.log('DRIVER ID:', store.getState().userSlice.user?.driverId);
                console.log('-----------------');
            } catch (_) { /* Redux not ready yet */ }
        }
        return token;
    } catch (error: any) {
        console.warn('⚠️ FCM token retrieval failed:', error?.message || error);
        return null;
    }
}

/* ================================================================
   FOREGROUND HANDLER — display notification when app is open
   ================================================================ */

export function setupForegroundHandler(): () => void {
    const unsubscribe = onMessage(
        getMessaging(),
        async (remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
            console.log('📩 Foreground message:', JSON.stringify(remoteMessage.data));

            const type = getNotificationType(remoteMessage.data as Record<string, string>);

            // 0. Handle FORCE_LOGOUT
            if (type === 'FORCE_LOGOUT') {
                const { Alert } = require('react-native');
                const { store } = require('../redux/store');
                const { logoutUser } = require('../service/utils/logoutHelper');
                
                Alert.alert(
                    'Session Ended',
                    'Your account was accessed from another device.',
                    [{ text: 'OK', onPress: () => logoutUser(store.dispatch) }],
                    { cancelable: false }
                );
                return;
            }

            // 0b. Handle incoming Video KYC call signals in foreground (handled by Top Big Call Banner)
            if (type === 'VIDEO_KYC_INCOMING_CALL') {
                globalEmitter.emit(EVENTS.VIDEO_KYC_INCOMING_CALL, remoteMessage.data);
                return;
            }

            if (type === 'VIDEO_KYC_CALL_CANCELLED' || type === 'VIDEO_KYC_CALL_MISSED') {
                const sid = remoteMessage.data?.sessionId ? String(remoteMessage.data.sessionId) : undefined;
                await cancelIncomingVideoKycCallNotification(sid);
                globalEmitter.emit(EVENTS.VIDEO_KYC_CALL_ENDED, remoteMessage.data);
                return;
            }

            // 1. Handle cancellations — emit event for dashboard to react
            if (CANCELLATION_TYPES.has(type)) {
                try {
                    globalEmitter.emit(EVENTS.TRIP_CANCELLED, remoteMessage.data);
                } catch (err) {
                    console.error('❌ Failed to emit cancellation event:', err);
                }
                // Still show the cancellation notification in the tray
            }

            // 2. Skip system notification for ride/assigned events when app is OPEN
            //    The socket event already triggers the in-app card UI directly.
            if (isValidRideNotification(remoteMessage.data as Record<string, string>)) {
                console.log('📩 [Foreground] Valid ride notification handled in-app, skipping system tray.');
                return;
            }

            // Skip system notification for support replies and chat messages when app is OPEN
            if (type === 'SUPPORT_REPLY' || type === 'CHAT_MESSAGE') {
                console.log(`📩 [Foreground] ${type} handled in-app, skipping system tray.`);
                return;
            }

            // For data-only messages, read title/body from data field
            let title = remoteMessage.notification?.title ?? (remoteMessage.data as any)?.title ?? 'New Notification';
            let body = remoteMessage.notification?.body ?? (remoteMessage.data as any)?.body ?? '';

            const formatted = formatNotificationText(title, body, type);
            title = formatted.title;
            body = formatted.body;

            // 3. Display all other notifications in the system tray
            const { store } = require('../redux/store');
            const isVibrationEnabled = store.getState()?.userSlice?.user?.isVibrationEnabled ?? true;
            
            const isScheduledAlert = type === 'SCHEDULED_REMINDER' || type === 'SCHEDULED_RIDE_STARTED';
            const isCancellation = CANCELLATION_TYPES.has(type);
            
            let channelId;
            if (isScheduledAlert) {
                channelId = await ensureScheduledChannel();
            } else if (isCancellation) {
                channelId = await ensureGeneralChannel();
            } else {
                channelId = await ensureChannel();
            }
            
            const notificationId = (remoteMessage.data?.trip_id || remoteMessage.data?.id || remoteMessage.data?.tripId || Date.now()).toString();
            
            // If it's a cancellation, cancel any existing ringing notification first
            if (isCancellation) {
                await notifee.cancelNotification(notificationId);
            }

            await notifee.displayNotification({
                id: notificationId,
                title,
                body,
                android: {
                    channelId,
                    importance: AndroidImportance.HIGH,
                    smallIcon: 'ic_launcher',
                    pressAction: { id: 'default' },
                    sound: isScheduledAlert ? 'sound_3' : 'default',
                    vibrationPattern: isVibrationEnabled ? [300, 500] : [],
                },
                ios: {
                    foregroundPresentationOptions: {
                        badge: true,
                        sound: true,
                        banner: true,
                    },
                    sound: isScheduledAlert ? 'sound_3.mp3' : 'default',
                },
                data: remoteMessage.data,
            });
        },
    );

    return unsubscribe;
}

/* ================================================================
   BACKGROUND / QUIT-STATE HANDLER
   Must be registered at index.js (top-level)
   ================================================================ */

/** Notification types that represent DIRECT ride assignments (must show in background) */
const ASSIGNMENT_TYPES = new Set([
    'ASSIGNED_RIDE',
    'RIDE_ASSIGNED',
    'TRIP_ASSIGNED',
    'ACTIVE_TRIP_WAKEUP',
]);

export function setupBackgroundHandler(): void {
    notifee.onBackgroundEvent(async ({ type, detail }) => {
        const data = (detail.notification?.data || {}) as Record<string, any>;
        const notifType = getNotificationType(data as Record<string, string>);
        if (notifType !== 'VIDEO_KYC_INCOMING_CALL') return;

        const sessionId = String(data.sessionId || '');
        if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'kyc_decline') {
            await cancelIncomingVideoKycCallNotification(sessionId);
            await declineIncomingKycCallHeadless(sessionId, data.driverId ? String(data.driverId) : undefined);
            return;
        }

        if (
            type === EventType.PRESS ||
            (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'kyc_accept')
        ) {
            await cancelIncomingVideoKycCallNotification(sessionId);
            const payload: IncomingVideoKycPayload = {
                sessionId,
                driverId: data.driverId ? String(data.driverId) : undefined,
                channelName: String(data.channelName || ''),
                token: String(data.token || ''),
                uid: data.uid !== undefined ? Number(data.uid) : 0,
                adminName: data.adminName ? String(data.adminName) : undefined,
                callerName: data.callerName ? String(data.callerName) : undefined,
                timeoutSeconds: data.timeoutSeconds,
                expiresAt: data.expiresAt ? String(data.expiresAt) : undefined,
                autoAccept: detail.pressAction?.id === 'kyc_accept',
            };
            cachedInitialKycCall = payload;
            globalEmitter.emit(EVENTS.VIDEO_KYC_INCOMING_CALL, payload);
        }
    });

    setBackgroundMessageHandler(getMessaging(), async remoteMessage => {
        console.log('📩 Background message:', JSON.stringify(remoteMessage.data));

        const type = getNotificationType(remoteMessage.data as Record<string, string>);

        // 0b. Handle Incoming / Cancelled / Missed Video KYC Call Push
        if (type === 'VIDEO_KYC_INCOMING_CALL') {
            await displayIncomingVideoKycCallNotification(remoteMessage.data as Record<string, any>);
            return;
        }

        if (type === 'VIDEO_KYC_CALL_CANCELLED') {
            const sid = remoteMessage.data?.sessionId ? String(remoteMessage.data.sessionId) : undefined;
            await cancelIncomingVideoKycCallNotification(sid);
            return;
        }

        if (type === 'VIDEO_KYC_CALL_MISSED') {
            const sid = remoteMessage.data?.sessionId ? String(remoteMessage.data.sessionId) : undefined;
            await cancelIncomingVideoKycCallNotification(sid);
            const chId = await ensureGeneralChannel();
            await notifee.displayNotification({
                id: `kyc_missed_${sid || Date.now()}`,
                title: String(remoteMessage.data?.title || 'Missed Video KYC Call'),
                body: String(remoteMessage.data?.body || 'You missed a Video KYC call from T2Drive Admin.'),
                android: {
                    channelId: chId,
                    importance: AndroidImportance.HIGH,
                    smallIcon: 'ic_launcher',
                    pressAction: { id: 'default' },
                },
                data: remoteMessage.data,
            });
            return;
        }

        // 0. Handle FORCE_LOGOUT
        if (type === 'FORCE_LOGOUT') {
            try {
                const { store } = require('../redux/store');
                const { logoutUser } = require('../service/utils/logoutHelper');
                await logoutUser(store.dispatch);
            } catch (err) {
                console.warn('Failed to handle FORCE_LOGOUT in background', err);
            }
            return;
        }

        // 🛡️ All valid ride notifications (NEW_RIDE_REQUEST, ASSIGNED_RIDE, etc) 
        // will show a high priority notification. For broadcast requests, we add a timeout.
        if (isValidRideNotification(remoteMessage.data as Record<string, string>)) {
            console.log(`📩 [Background] Valid ride notification (${type}) — showing system notification.`);
        }

        // For CHAT_MESSAGE, we also increment unread count in Redux
        if (type === 'CHAT_MESSAGE') {
            try {
                const { store } = require('../redux/store');
                const { incrementUnreadCount } = require('../redux/chatSlice');
                const rideId = remoteMessage.data?.trip_id || remoteMessage.data?.id || remoteMessage.data?.tripId || remoteMessage.data?.rideId;
                if (rideId) {
                    store.dispatch(incrementUnreadCount(String(rideId)));
                }
            } catch (err) {
                console.warn('Failed to increment unread count from background handler', err);
            }
        }

        const isLiveRideRequest = type === 'NEW_RIDE_REQUEST' || type === 'RIDE_REQUEST';
        const isScheduledAlert = type === 'SCHEDULED_REMINDER' || type === 'SCHEDULED_RIDE_STARTED';
        const isWakeUp = type === 'ACTIVE_TRIP_WAKEUP';
        const isBroadcast = isLiveRideRequest; // Live ride requests auto-expire
        const isCancellation = CANCELLATION_TYPES.has(type);

        let channelId;
        if (isScheduledAlert) {
            channelId = await ensureScheduledChannel();
        } else if (isCancellation) {
            channelId = await ensureGeneralChannel();
        } else {
            channelId = await ensureChannel();
        }

        // For data-only messages, read title/body from data field
        let title = String(remoteMessage.notification?.title ?? remoteMessage.data?.title ?? 'New Notification');
        let body = String(remoteMessage.notification?.body ?? remoteMessage.data?.body ?? '');

        const formatted = formatNotificationText(title, body, type);
        title = formatted.title;
        body = formatted.body;
        const notificationId = String(remoteMessage.data?.trip_id || remoteMessage.data?.id || remoteMessage.data?.tripId || Date.now());

        // Skip if this ride request was already rejected locally
        if (isLiveRideRequest && isRideNotificationRejected(notificationId)) {
            console.log(`📩 [Background] Ignoring Push for rejected ride ${notificationId}`);
            return;
        }

        // If it's a cancellation, cancel any existing ringing notification first
        if (isCancellation) {
            await notifee.cancelNotification(notificationId);
        }

        // Custom layout for New Ride Requests on Android
        if (isLiveRideRequest && Platform.OS === 'android') {
            const rawFare = String(remoteMessage.data?.fare || remoteMessage.data?.amount || remoteMessage.data?.total_fare || '0');
            const fareFormatted = rawFare.startsWith('₹') ? rawFare : `₹${rawFare}`;

            let distanceFormatted = 'Unknown';
            const distanceMeters = remoteMessage.data?.distanceToUser;
            if (distanceMeters) {
                distanceFormatted = `${(Number(distanceMeters) / 1000).toFixed(1)} km`;
            } else if (remoteMessage.data?.distance_km) {
                distanceFormatted = `${remoteMessage.data.distance_km} km`;
            } else if (remoteMessage.data?.distance) {
                distanceFormatted = String(remoteMessage.data.distance);
            }

            displayCustomNotification({
                tripId: notificationId,
                distance: distanceFormatted,
                fare: fareFormatted
            });
            return;
        }

        await notifee.displayNotification({
            id: notificationId,
            title,
            body,
            android: {
                channelId,
                importance: AndroidImportance.HIGH,
                smallIcon: 'ic_launcher',
                pressAction: { id: 'default' },
                sound: isScheduledAlert || isWakeUp ? 'sound_3' : 'default',
                ...(isBroadcast ? { timeoutAfter: 20000 } : {}),
                ...(isLiveRideRequest || isWakeUp ? { fullScreenAction: { id: 'default' } } : {}),
            },
            ios: {
                sound: isScheduledAlert || isWakeUp ? 'sound_3.mp3' : 'default',
            },
            data: remoteMessage.data,
        });
    });
}

/* ================================================================
   TOKEN REFRESH LISTENER
   ================================================================ */

export function onTokenRefresh(
    callback: (token: string) => void,
): () => void {
    return firebaseOnTokenRefresh(getMessaging(), callback);
}

/* ================================================================
   NOTIFICATION OPENED HANDLER (Foregrounding App on Tap)
   
   Two scenarios:
   1. Background → user taps notification → app comes to foreground
   2. Quit state → user taps notification → app cold-starts
   ================================================================ */

// 2. App was completely killed, user taps notification
// Capture this as early as possible (at file load) to avoid missing it due to race conditions
import { getInitialRideRequest } from './CustomNotificationService';

(() => { 
    try { 
        return Promise.all([
            getInitialNotification(getMessaging()),
            getInitialRideRequest(),
            notifee.getInitialNotification(),
        ]).then(([remoteMessage, customMessage, notifeeInitial]) => {
            if (notifeeInitial?.notification?.data) {
                const nData = notifeeInitial.notification.data as Record<string, any>;
                if (getNotificationType(nData as Record<string, string>) === 'VIDEO_KYC_INCOMING_CALL') {
                    cachedInitialKycCall = {
                        sessionId: String(nData.sessionId || ''),
                        driverId: nData.driverId ? String(nData.driverId) : undefined,
                        channelName: String(nData.channelName || ''),
                        token: String(nData.token || ''),
                        uid: nData.uid !== undefined ? Number(nData.uid) : 0,
                        adminName: nData.adminName ? String(nData.adminName) : undefined,
                        callerName: nData.callerName ? String(nData.callerName) : undefined,
                        timeoutSeconds: nData.timeoutSeconds,
                        expiresAt: nData.expiresAt ? String(nData.expiresAt) : undefined,
                        autoAccept: notifeeInitial.pressAction?.id === 'kyc_accept',
                    };
                }
            }
            return (customMessage ? { data: customMessage } : remoteMessage) as FirebaseMessagingTypes.RemoteMessage | null;
        });
    } catch(e) { 
        return Promise.resolve(null); 
    } 
})()
    .then(remoteMessage => {
        if (!remoteMessage) return;

        console.log('✅ [Quit→Launch] Early capture of initial notification:', JSON.stringify(remoteMessage.data));
        
        // Cache for hooks like useRideFeed
        cachedInitialNotification = remoteMessage;

        const type = getNotificationType(remoteMessage.data as Record<string, string>);

        if (type === 'FORCE_LOGOUT') {
            try {
                const { store } = require('../redux/store');
                const { logoutUser } = require('../service/utils/logoutHelper');
                logoutUser(store.dispatch);
            } catch (err) {
                console.warn('Failed to handle FORCE_LOGOUT on launch', err);
            }
            return;
        }

        // Emit after a short delay to ensure app navigation and listeners are ready
        if (isValidRideNotification(remoteMessage.data as Record<string, string>) || type === 'LOW_WALLET_BALANCE' || type === 'WALLET_TRANSACTION' || type === 'SCHEDULED_REMINDER' || type === 'CHAT_MESSAGE') {
            setTimeout(() => {
                // 🛡️ Prevent duplicate processing: Only emit if it hasn't been consumed directly by a hook
                if (cachedInitialNotification) {
                    globalEmitter.emit(EVENTS.NOTIFICATION_OPENED, remoteMessage?.data);
                    cachedInitialNotification = null; // Clear after emitting
                } else {
                    console.log('✅ [Quit→Launch] Initial notification already consumed, skipping delayed emit.');
                }
            }, 1500);
        }
    })
    .catch(err => console.warn('[notificationService] Early capture error:', err));

export function setupNotificationOpenedHandler(
    navigate: (screen: string, params?: any) => void,
) {
    const handleNotificationAction = (data: any) => {
        const type = getNotificationType(data as Record<string, string>);
        console.log('🔔 Handling notification action for type:', type);

        if (type === 'FORCE_LOGOUT') {
            // Already logged out by background handler or launch handler, but just in case
            try {
                const { store } = require('../redux/store');
                const { logoutUser } = require('../service/utils/logoutHelper');
                logoutUser(store.dispatch);
            } catch (e) {}
            return;
        }

        if (type === 'VIDEO_KYC_INCOMING_CALL') {
            globalEmitter.emit(EVENTS.VIDEO_KYC_INCOMING_CALL, data);
        } else if (isValidRideNotification(data as Record<string, string>)) {
            // Emit so useRideFeed can verify the trip and show the card
            globalEmitter.emit(EVENTS.NOTIFICATION_OPENED, data);
        } else if (type === 'SCHEDULED_REMINDER') {
            navigate('ScheduledRides');
        } else if (type === 'LOW_WALLET_BALANCE') {
            navigate('RechargePlanScreen');
        } else if (type === 'WALLET_TRANSACTION') {
            navigate('RideWalletScreen');
        } else if (type === 'SUPPORT_REPLY') {
            navigate('HelpCenter_Nav', { openChat: true });
        } else if (type === 'CHAT_MESSAGE') {
            const rideId = data.trip_id || data.id || data.tripId || data.rideId;
            if (rideId) {
                navigate('ChatScreen', { rideId });
            }
        }
    };

    // 1. App is running in background, user taps notification
    const unsubscribeFCM = onNotificationOpenedApp(getMessaging(), remoteMessage => {
        console.log('✅ [Background→Foreground] Notification opened:', JSON.stringify(remoteMessage.data));
        handleNotificationAction(remoteMessage.data);
    });

    // 2. App was cold-started (getInitialNotification emitted this via globalEmitter)
    const unsubscribeEmitter = globalEmitter.on(EVENTS.NOTIFICATION_OPENED, (data) => {
        const type = getNotificationType(data as Record<string, string>);
        // Only handle non-ride notifications here to avoid conflict with useRideFeed
        if (type === 'LOW_WALLET_BALANCE' || type === 'WALLET_TRANSACTION' || type === 'SCHEDULED_REMINDER' || type === 'CHAT_MESSAGE') {
            console.log('✅ [Emitter] Handling cold-start navigation for:', type);
            handleNotificationAction(data);
        }
    });

    // 3. Notifee foreground tap / action button handler (for heads-up KYC calls)
    const unsubscribeNotifee = notifee.onForegroundEvent(async ({ type, detail }) => {
        const data = (detail.notification?.data || {}) as Record<string, any>;
        if (getNotificationType(data as Record<string, string>) !== 'VIDEO_KYC_INCOMING_CALL') return;

        const sessionId = String(data.sessionId || '');
        if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'kyc_decline') {
            await cancelIncomingVideoKycCallNotification(sessionId);
            await declineIncomingKycCallHeadless(sessionId, data.driverId ? String(data.driverId) : undefined);
            globalEmitter.emit(EVENTS.VIDEO_KYC_CALL_ENDED, { sessionId });
            return;
        }

        if (
            type === EventType.PRESS ||
            (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'kyc_accept')
        ) {
            await cancelIncomingVideoKycCallNotification(sessionId);
            globalEmitter.emit(EVENTS.VIDEO_KYC_INCOMING_CALL, {
                ...data,
                autoAccept: detail.pressAction?.id === 'kyc_accept',
            });
        }
    });

    return () => {
        unsubscribeFCM();
        unsubscribeEmitter();
        unsubscribeNotifee();
    };
}
