import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Pressable, Animated, Image } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Text } from '../../../Components';
import { hS as s, vS as vs, ms } from '../../../lib/scale';
import { useAppTheme } from '../../../context/ThemeContext';
import { getLanguageScaledSize } from '../../../utils/languageSizings';
import { resolveImageUrl } from '../../../utils/imageUtils';

interface Props {
    isOnline: boolean;
    driverName: string;
    rating?: number;
    totalTrips?: number;
    profileImage?: string;
    onSettingsPress: () => void;
    onProfilePress: () => void;
    walletBalance?: number;
}

const DashboardProfileHeader: React.FC<Props> = ({
    isOnline,
    driverName,
    rating = 0,
    totalTrips = 0,
    profileImage,
    onSettingsPress,
    onProfilePress,
    walletBalance,
}) => {
    const { theme, isDark } = useAppTheme();
    const { t } = useTranslation();
    const [imgError, setImgError] = React.useState(false);

    // Reset error when the actual photo changes (e.g. new selfie uploaded)
    React.useEffect(() => {
        setImgError(false);
    }, [profileImage]);

    const pulseAnim = useRef(new Animated.Value(1)).current;

    // ── Greeting based on time ──
    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 12) {
            return t('good_morning');
        }
        if (hour < 17) {
            return t('good_afternoon');
        }
        return t('good_evening');
    };

    // ── Online pulse animation ──
    useEffect(() => {
        if (isOnline) {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.25, duration: 900, useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
                ])
            ).start();
        } else {
            pulseAnim.stopAnimation();
            pulseAnim.setValue(1);
        }
    }, [isOnline, pulseAnim]);

    return (
        <View style={[styles.header, { backgroundColor: theme.colors.background, borderBottomColor: isDark ? theme.colors.border : '#E2E8F0' }]}>
            <Pressable style={styles.profileLeft} onPress={onProfilePress}>
                <View style={styles.avatarWrapper}>
                    {isOnline && (
                        <Animated.View style={[styles.pulseRing, { transform: [{ scale: pulseAnim }] }]} />
                    )}
                    <View style={[styles.avatarPlaceholder, isDark && { backgroundColor: theme.colors.card }]}>
                        <Text style={[styles.avatarInitials, { color: isDark ? theme.colors.text : '#0F172A' }]}>
                            {driverName ? driverName.charAt(0).toUpperCase() : 'D'}
                        </Text>
                        {profileImage && profileImage.trim() !== '' && !imgError && (
                            <Image
                                source={{ uri: resolveImageUrl(profileImage) }}
                                style={[styles.avatarImage, { position: 'absolute', top: 0, left: 0 }]}
                                onError={() => setImgError(true)}
                            />
                        )}
                    </View>
                </View>

                <View style={{ marginLeft: s(14), flex: 1 }}>
                    <Text style={[styles.greeting, { color: isDark ? theme.colors.text : '#0F172A' }]} numberOfLines={1} adjustsFontSizeToFit>
                        {getGreeting()}, <Text style={[styles.userName, isDark && { color: theme.colors.textMuted }]}>{driverName}</Text>
                    </Text>
                    <View style={styles.metaRow}>
                        <View style={[styles.onlineStatusBadge, { backgroundColor: isOnline ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)' }]}>
                            <View style={[styles.onlineDot, { backgroundColor: isOnline ? '#22C55E' : '#9CA3AF' }]} />
                            <Text style={[styles.onlineStatusText, { color: isOnline ? '#16A34A' : '#6B7280' }]}>
                                {isOnline ? t('you_are_online') : t('you_are_offline')}
                            </Text>
                        </View>

                        {walletBalance !== undefined && (
                            <View style={[styles.badge, { marginLeft: s(8), backgroundColor: isDark ? 'rgba(22, 163, 74, 0.15)' : '#DCFCE7' }]}>
                                <Ionicons name="wallet-outline" size={ms(12)} color="#16A34A" style={{ marginRight: s(4) }} />
                                <Text style={[styles.badgeText, { color: '#16A34A' }]} numberOfLines={1} adjustsFontSizeToFit>
                                    ₹{Math.floor(walletBalance).toLocaleString('en-IN')}
                                </Text>
                            </View>
                        )}
                    </View>

                </View>
            </Pressable>

            <Pressable style={[styles.settingsBtn, { backgroundColor: isDark ? theme.colors.card : '#EEF2F7' }]} onPress={onSettingsPress}>
                <Ionicons name="options-outline" size={s(24)} color={isDark ? '#FFFFFF' : '#1E293B'} />
            </Pressable>
        </View>
    );
};

export default DashboardProfileHeader;

const styles = StyleSheet.create({
    header: {
        paddingHorizontal: s(16),
        paddingVertical: vs(10),
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#F5F6FA',
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#E2E8F0',
    },
    profileLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
        marginRight: s(12),
    },
    avatarWrapper: {
        width: s(58),
        height: s(58),
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarPlaceholder: {
        width: s(54),
        height: s(54),
        borderRadius: ms(27),
        backgroundColor: '#EEF2F7',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitials: {
        fontSize: s(22),
        fontWeight: '800',
        color: '#0F172A',
    },
    avatarImage: {
        width: s(54),
        height: s(54),
        borderRadius: ms(27),
    },
    pulseRing: {
        position: 'absolute',
        width: s(58),
        height: s(58),
        borderRadius: ms(29),
        backgroundColor: 'rgba(34,197,94,0.15)',
    },
    statusDot: {
        position: 'absolute',
        bottom: vs(1),
        right: s(1),
        width: s(12),
        height: s(12),
        borderRadius: ms(6),
        borderWidth: 2,
        borderColor: '#fff',
    },
    greeting: {
        fontSize: getLanguageScaledSize(17),
        fontWeight: '800',
        color: '#0F172A',
    },
    userName: {
        fontSize: getLanguageScaledSize(15),
        fontWeight: '400',
        color: '#64748B',
    },
    addressRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: vs(2),
    },
    addressText: {
        fontSize: getLanguageScaledSize(12),
        color: '#3B82F6',
        marginLeft: s(4),
        fontWeight: '500',
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: vs(2),
    },
    onlineStatusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: s(8),
        paddingVertical: vs(4),
        borderRadius: ms(12),
    },
    onlineDot: {
        width: s(6),
        height: s(6),
        borderRadius: ms(3),
        marginRight: s(6),
    },
    onlineStatusText: {
        fontSize: getLanguageScaledSize(13),
        fontWeight: '600',
    },
    dot: {
        marginHorizontal: s(6),
        color: '#94A3B8',
    },
    badge: {
        backgroundColor: '#FEF3C7',
        paddingHorizontal: s(10),
        paddingVertical: vs(3),
        borderRadius: ms(12),
        flexDirection: 'row',
        alignItems: 'center',
    },
    badgeText: {
        fontSize: getLanguageScaledSize(12),
        fontWeight: '600',
        color: '#D97706',
    },

    settingsBtn: {
        padding: ms(10),
        backgroundColor: '#EEF2F7',
        borderRadius: ms(25),
    },
});
