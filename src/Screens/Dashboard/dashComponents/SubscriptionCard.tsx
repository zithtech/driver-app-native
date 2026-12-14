import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../context/ThemeContext';
import { useNavigation, NavigationProp } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { hS as s, vS as vs, mS as ms } from '../../../lib/scale';
import { Text } from '../../../Components';
import { WalletSummary, formatINR } from '../../../utils/walletUtils';

interface RideWalletCardProps {
  walletSummary: WalletSummary;
}

const RechargeCard: React.FC<RideWalletCardProps> = ({ walletSummary }) => {
  const { t } = useTranslation();
  const { isDark, theme } = useAppTheme();
  const navigation = useNavigation<NavigationProp<any>>();

  const available = walletSummary?.available_balance ?? 0;
  const isLowBalance = available <= (walletSummary?.low_balance_threshold ?? 100);
  const isEmpty = available <= 0;

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.card, borderColor: isDark ? '#374151' : '#E2E8F0' }]}>
      {/* Top Wallet Gradient Header */}
      <LinearGradient
        colors={isEmpty ? ['#EF4444', '#B91C1C'] : isLowBalance ? ['#F59E0B', '#D97706'] : ['#22C55E', '#15803D']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.topBanner}
      >
        <View style={{ flex: 1 }}>
          <View style={styles.labelRow}>
            <Ionicons name="wallet-outline" size={ms(15)} color="#FFFFFF" />
            <Text style={styles.bannerLabel}>{t('available_ride_balance', 'Available Ride Balance')}</Text>
          </View>
          <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
            {formatINR(available)}
          </Text>
          <View style={styles.pillRow}>
            <View style={styles.neverExpiresPill}>
              <Ionicons name="infinite" size={ms(12)} color="#FFFFFF" />
              <Text style={styles.neverExpiresText}>{t('never_expires', 'Never Expires')}</Text>
            </View>
            <View style={styles.neverExpiresPill}>
              <Ionicons name="flash" size={ms(11)} color="#FDE047" />
              <Text style={styles.neverExpiresText}>{t('10x_value', '10x Ride Value')}</Text>
            </View>
          </View>
        </View>

        <Pressable
          style={styles.rechargeCta}
          onPress={() => navigation.navigate('RechargePlanScreen')}
        >
          <Ionicons name="add-circle" size={ms(16)} color={isEmpty ? '#B91C1C' : '#15803D'} />
          <Text style={[styles.rechargeCtaText, { color: isEmpty ? '#B91C1C' : '#15803D' }]}>
            {t('recharge', 'Recharge')}
          </Text>
        </Pressable>
      </LinearGradient>

      {/* Low Balance Alert Row */}
      {isLowBalance && (
        <Pressable
          onPress={() => navigation.navigate('RechargePlanScreen')}
          style={[styles.warningRow, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB' }]}
        >
          <Ionicons name="warning-outline" size={ms(16)} color="#D97706" />
          <Text style={[styles.warningText, { color: isDark ? '#FCD34D' : '#92400E' }]} numberOfLines={2}>
            {isEmpty
              ? t('empty_wallet_dashboard_msg', 'Your ride wallet balance is ₹0. Recharge ₹100 to get ₹1,000 ride value.')
              : t('low_wallet_dashboard_msg', 'Low ride balance. Recharge now to avoid ride interruptions.')}
          </Text>
        </Pressable>
      )}

      {/* Totals Row */}
      <View style={styles.statsRow}>
        <View style={styles.statCol}>
          <Text style={[styles.statLabel, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
            {t('total_credited', 'Total Credited')}
          </Text>
          <Text style={[styles.statVal, { color: '#16A34A' }]}>
            {formatINR(walletSummary?.total_credited ?? 0)}
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: isDark ? '#374151' : '#E2E8F0' }]} />

        <View style={styles.statCol}>
          <Text style={[styles.statLabel, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
            {t('total_consumed', 'Ride Consumed')}
          </Text>
          <Text style={[styles.statVal, { color: theme.colors.text }]}>
            {formatINR(walletSummary?.total_deducted ?? 0)}
          </Text>
        </View>
      </View>

      {/* Footer */}
      <View style={[styles.footer, { borderTopColor: isDark ? '#374151' : '#F1F5F9' }]}>
        <Text style={[styles.footerNote, { color: isDark ? '#9CA3AF' : '#64748B' }]} numberOfLines={1}>
          {t('deducted_only_after_ride', 'Deducted only after ride completion')}
        </Text>
        <Pressable style={styles.historyBtn} onPress={() => navigation.navigate('RideWalletScreen')}>
          <Text style={styles.historyBtnText}>{t('view_ride_wallet', 'Ride Wallet')}</Text>
          <Ionicons name="chevron-forward" size={ms(14)} color="#16A34A" />
        </Pressable>
      </View>
    </View>
  );
};

export default RechargeCard;

const styles = StyleSheet.create({
  card: {
    marginHorizontal: s(12),
    marginTop: vs(8),
    borderRadius: ms(16),
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
    overflow: 'hidden',
  },
  topBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: ms(16),
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: s(6) },
  bannerLabel: { color: 'rgba(255,255,255,0.9)', fontSize: ms(12), fontWeight: '600' },
  balanceValue: { color: '#FFFFFF', fontSize: ms(26), fontWeight: '800', marginTop: vs(4) },
  pillRow: { flexDirection: 'row', gap: s(8), marginTop: vs(8), flexWrap: 'wrap' },
  neverExpiresPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: s(8),
    paddingVertical: vs(3),
    borderRadius: ms(10),
    gap: s(4),
  },
  neverExpiresText: { color: '#FFFFFF', fontSize: ms(10), fontWeight: '700' },
  rechargeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: s(12),
    paddingVertical: vs(8),
    borderRadius: ms(20),
    gap: s(5),
    marginLeft: s(10),
  },
  rechargeCtaText: { fontSize: ms(12), fontWeight: '800' },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingVertical: vs(8),
    gap: s(8),
  },
  warningText: { flex: 1, fontSize: ms(11), fontWeight: '600', lineHeight: ms(15) },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: vs(12),
    paddingHorizontal: s(16),
  },
  statCol: { flex: 1 },
  statLabel: { fontSize: ms(11), fontWeight: '600', marginBottom: vs(2) },
  statVal: { fontSize: ms(15), fontWeight: '800' },
  divider: { width: 1, height: vs(28), marginHorizontal: s(12) },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(16),
    paddingVertical: vs(10),
    borderTopWidth: 1,
  },
  footerNote: { flex: 1, fontSize: ms(11), fontWeight: '500', marginRight: s(8) },
  historyBtn: { flexDirection: 'row', alignItems: 'center', gap: s(2) },
  historyBtnText: { fontSize: ms(12), fontWeight: '700', color: '#16A34A' },
});
