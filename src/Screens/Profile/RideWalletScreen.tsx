import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
  Modal,
  Platform,
  ToastAndroid,
} from 'react-native';
import { useSelector } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { RootState } from '../../redux/store';
import {
  useGetRideWalletSummaryQuery,
  useGetRideWalletTransactionsQuery,
} from '../../service/driverApi';
import { useTranslation } from 'react-i18next';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Clipboard from '@react-native-clipboard/clipboard';
import AppStatusBar from '../../Components/AppStatusBar';
import { useAppTheme } from '../../context/ThemeContext';
import {
  normalizeWalletSummary,
  normalizeWalletTransactions,
  NormalizedWalletTransaction,
  formatINR,
} from '../../utils/walletUtils';

type FilterTab = 'ALL' | 'RECHARGE' | 'COMPLETED_RIDE' | 'ADMIN_ADJUSTMENT';

const getTxVisuals = (tx: NormalizedWalletTransaction) => {
  if (tx.source === 'RECHARGE' || tx.transaction_type === 'CREDIT') {
    return { name: 'arrow-down-circle-outline', color: '#16a34a', bg: '#dcfce7' };
  }
  if (tx.source === 'COMPLETED_RIDE' || tx.transaction_type === 'DEBIT') {
    return { name: 'car-outline', color: '#ef4444', bg: '#fee2e2' };
  }
  return { name: 'options-outline', color: '#2563eb', bg: '#dbeafe' };
};

const RideWalletScreen = ({ navigation }: any) => {
  const { t } = useTranslation();
  const { isDark } = useAppTheme();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [selectedTx, setSelectedTx] = useState<NormalizedWalletTransaction | null>(null);

  const user = useSelector((state: RootState) => state.userSlice.user);
  const driverId = user?.driverId || '';
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();

  const {
    data: summaryResult,
    refetch: refetchSummary,
    isFetching: isSummaryFetching,
  } = useGetRideWalletSummaryQuery(driverId, { skip: !driverId });

  const {
    data: transactionsResult,
    refetch: refetchTransactions,
    isFetching: isTransactionsFetching,
  } = useGetRideWalletTransactionsQuery({ limit: 100, offset: 0 }, { skip: !driverId });

  const summary = useMemo(() => normalizeWalletSummary(summaryResult), [summaryResult]);
  const transactions = useMemo(
    () => normalizeWalletTransactions(transactionsResult),
    [transactionsResult]
  );

  const filteredTransactions = useMemo(() => {
    if (activeTab === 'ALL') return transactions;
    return transactions.filter((tx) => tx.source === activeTab);
  }, [transactions, activeTab]);

  const isLowBalance = summary.available_balance <= summary.low_balance_threshold;
  const isLoading = (isSummaryFetching || isTransactionsFetching) && !summaryResult && !transactionsResult;

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([refetchSummary(), refetchTransactions()]);
    setIsRefreshing(false);
  }, [refetchSummary, refetchTransactions]);

  const handleCopy = (val: string) => {
    if (!val) return;
    Clipboard.setString(val);
    if (Platform.OS === 'android') {
      ToastAndroid.show('Copied to clipboard', ToastAndroid.SHORT);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#F8FAFC' }]}>
      {isFocused && <AppStatusBar backgroundColor="transparent" barStyle={isDark ? 'light-content' : 'dark-content'} />}

      {/* Header */}
      <View style={[styles.headerRow, { paddingTop: insets.top + 10, backgroundColor: isDark ? '#1F2937' : '#FFFFFF', borderBottomColor: isDark ? '#374151' : '#E2E8F0' }]}>
        <View style={styles.headerLeft}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backButton} hitSlop={10}>
            <Ionicons name="arrow-back" size={24} color={isDark ? '#ffffff' : '#0f172a'} />
          </Pressable>
          <View>
            <Text style={[styles.headerTitle, { color: isDark ? '#ffffff' : '#0f172a' }]}>
              {t('ride_wallet', 'Ride Wallet')}
            </Text>
            <Text style={[styles.headerSub, { color: isDark ? '#9ca3af' : '#64748b' }]}>
              {t('prepaid_ride_value_wallet', '10x Prepaid Ride Value • Never Expires')}
            </Text>
          </View>
        </View>
        <Pressable onPress={() => navigation.navigate('HelpCenterScreen')} hitSlop={10}>
          <Ionicons name="help-circle-outline" size={24} color={isDark ? '#ffffff' : '#0f172a'} />
        </Pressable>
      </View>

      <FlatList
        data={filteredTransactions}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 36, paddingTop: 14 }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} colors={['#16a34a']} />}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            {/* Green Summary Card */}
            <LinearGradient colors={['#22c55e', '#15803d']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.greenCard}>
              <View style={styles.greenCardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.greenCardLabel}>{t('available_ride_balance', 'Available Ride Balance')}</Text>
                  <Text style={styles.greenCardValue}>{formatINR(summary.available_balance)}</Text>
                  <View style={styles.badgeRow}>
                    <View style={styles.pill}>
                      <Ionicons name="infinite" size={13} color="#FFFFFF" />
                      <Text style={styles.pillText}>{t('never_expires', 'Never Expires')}</Text>
                    </View>
                    <View style={styles.pill}>
                      <Ionicons name="shield-checkmark-outline" size={12} color="#FFFFFF" />
                      <Text style={styles.pillText}>{t('non_refundable', 'Non-refundable')}</Text>
                    </View>
                  </View>
                </View>

                <Pressable style={styles.rechargeBtn} onPress={() => navigation.navigate('RechargePlanScreen')}>
                  <Ionicons name="flash" size={15} color="#15803d" />
                  <Text style={styles.rechargeBtnText}>{t('recharge_10x', 'Recharge 10x')}</Text>
                </Pressable>
              </View>

              <View style={styles.greenCardDivider} />

              <View style={styles.greenCardBottom}>
                <View style={styles.greenCardStat}>
                  <Text style={styles.statLabel}>{t('total_recharge_credited', 'Total Value Credited')}</Text>
                  <Text style={styles.statValue}>{formatINR(summary.total_credited)}</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.greenCardStat}>
                  <Text style={styles.statLabel}>{t('total_ride_consumed', 'Total Ride Consumed')}</Text>
                  <Text style={styles.statValue}>{formatINR(summary.total_deducted)}</Text>
                </View>
              </View>
            </LinearGradient>

            {/* Low Balance Alert */}
            {isLowBalance && (
              <Pressable
                onPress={() => navigation.navigate('RechargePlanScreen')}
                style={[styles.lowBalanceBanner, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : '#FEF3C7', borderColor: '#F59E0B' }]}
              >
                <Ionicons name="warning-outline" size={20} color="#D97706" />
                <View style={{ flex: 1, marginHorizontal: 10 }}>
                  <Text style={[styles.lowBalanceTitle, { color: isDark ? '#FCD34D' : '#92400E' }]}>
                    {summary.available_balance <= 0
                      ? t('wallet_empty_title', 'Ride balance is ₹0')
                      : t('low_wallet_balance', 'Low Ride Wallet Balance')}
                  </Text>
                  <Text style={[styles.lowBalanceSub, { color: isDark ? '#FDE68A' : '#B45309' }]}>
                    {t('low_balance_tap_recharge', 'Recharge ₹100 to receive ₹1,000 ride value instantly.')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#D97706" />
              </Pressable>
            )}

            {/* Policy Note */}
            <View style={[styles.noteCard, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF', borderColor: isDark ? '#374151' : '#E2E8F0' }]}>
              <Ionicons name="information-circle-outline" size={18} color="#16a34a" />
              <Text style={[styles.noteText, { color: isDark ? '#CBD5E1' : '#475569' }]}>
                Ride charges are deducted only after successful ride completion. Your cash/earnings wallet remains completely separate.
              </Text>
            </View>

            {/* Filter Tabs */}
            <View style={styles.filterTabsRow}>
              {([
                { key: 'ALL', label: 'All' },
                { key: 'RECHARGE', label: 'Recharges' },
                { key: 'COMPLETED_RIDE', label: 'Ride Deductions' },
                { key: 'ADMIN_ADJUSTMENT', label: 'Adjustments' },
              ] as { key: FilterTab; label: string }[]).map((tab) => {
                const selected = activeTab === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setActiveTab(tab.key)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: selected ? '#16a34a' : isDark ? '#1F2937' : '#FFFFFF',
                        borderColor: selected ? '#16a34a' : isDark ? '#374151' : '#E2E8F0',
                      },
                    ]}
                  >
                    <Text style={[styles.filterChipText, { color: selected ? '#FFFFFF' : isDark ? '#CBD5E1' : '#475569' }]}>
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionHeader, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
              {t('ride_wallet_history', 'Recharge & Ride Deduction History')}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const iconConfig = getTxVisuals(item);
          const isPositive = item.signed_amount >= 0;
          const txDate = new Date(item.created_at);
          const displayDate = isNaN(txDate.getTime())
            ? ''
            : `${txDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}, ${txDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;

          return (
            <Pressable
              onPress={() => setSelectedTx(item)}
              style={[styles.txnItem, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF', borderColor: isDark ? '#374151' : '#E2E8F0' }]}
            >
              <View style={[styles.txnIconWrap, { backgroundColor: isDark ? '#374151' : iconConfig.bg }]}>
                <Ionicons name={iconConfig.name} size={18} color={iconConfig.color} />
              </View>

              <View style={styles.txnContent}>
                <View style={styles.txnInfo}>
                  <Text style={[styles.txnItemTitle, { color: isDark ? '#ffffff' : '#0f172a' }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.txnItemSubtitle, { color: isDark ? '#9ca3af' : '#64748b' }]} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                  <Text style={[styles.txnItemDate, { color: isDark ? '#9ca3af' : '#64748b' }]} numberOfLines={1}>
                    {displayDate} • Ref: {item.transaction_reference}
                  </Text>
                </View>

                <View style={styles.txnRightContent}>
                  <Text style={[styles.txnItemAmount, { color: isPositive ? '#16a34a' : '#ef4444' }]}>
                    {isPositive ? '+' : '-'} {formatINR(item.amount)}
                  </Text>
                  {item.balance_after !== null && (
                    <Text style={[styles.txnItemBalance, { color: isDark ? '#9ca3af' : '#64748b' }]}>
                      Bal: {formatINR(item.balance_after)}
                    </Text>
                  )}
                  <Text style={{ fontSize: 9, fontWeight: '700', color: item.status === 'FAILED' ? '#EF4444' : item.status === 'PENDING' ? '#D97706' : '#16A34A', marginTop: 2 }}>
                    {item.status}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="receipt-outline" size={50} color={isDark ? '#4b5563' : '#cbd5e1'} />
            <Text style={[styles.emptyText, { color: isDark ? '#9ca3af' : '#94a3b8' }]}>
              {isLoading ? 'Loading ride wallet ledger...' : 'No ride wallet transactions yet'}
            </Text>
          </View>
        }
      />

      {/* Ledger Entry Detail Modal */}
      <Modal visible={!!selectedTx} transparent animationType="slide" onRequestClose={() => setSelectedTx(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedTx(null)} />
        {selectedTx && (
          <View style={[styles.detailSheet, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF', paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>{selectedTx.title}</Text>
              <Pressable onPress={() => setSelectedTx(null)} hitSlop={10}>
                <Ionicons name="close" size={22} color={isDark ? '#9CA3AF' : '#475569'} />
              </Pressable>
            </View>

            <Text style={[styles.sheetAmount, { color: selectedTx.signed_amount >= 0 ? '#16a34a' : '#ef4444' }]}>
              {selectedTx.signed_amount >= 0 ? '+' : '-'}{formatINR(selectedTx.amount)}
            </Text>

            <View style={[styles.detailBox, { backgroundColor: isDark ? '#111827' : '#F8FAFC', borderColor: isDark ? '#374151' : '#E2E8F0' }]}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Reference ID</Text>
                <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} onPress={() => handleCopy(selectedTx.transaction_reference)}>
                  <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>{selectedTx.transaction_reference}</Text>
                  <Ionicons name="copy-outline" size={14} color="#64748B" />
                </Pressable>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Source / Type</Text>
                <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                  {selectedTx.source} ({selectedTx.transaction_type})
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Status</Text>
                <Text style={[styles.detailValue, { color: selectedTx.status === 'FAILED' ? '#EF4444' : selectedTx.status === 'PENDING' ? '#D97706' : '#16A34A' }]}>
                  {selectedTx.status}
                </Text>
              </View>
              {selectedTx.actual_payment_amount !== null && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Actual Payment Paid</Text>
                  <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                    {formatINR(selectedTx.actual_payment_amount)}
                  </Text>
                </View>
              )}
              {selectedTx.payment_reference && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Payment Ref</Text>
                  <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>{selectedTx.payment_reference}</Text>
                </View>
              )}
              {selectedTx.ride_id && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Ride ID</Text>
                  <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>#{selectedTx.ride_id}</Text>
                </View>
              )}
              {selectedTx.balance_before !== null && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Balance Before</Text>
                  <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                    {formatINR(selectedTx.balance_before)}
                  </Text>
                </View>
              )}
              {selectedTx.balance_after !== null && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Balance After</Text>
                  <Text style={[styles.detailValue, { color: '#16A34A' }]}>
                    {formatINR(selectedTx.balance_after)}
                  </Text>
                </View>
              )}
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Date & Time</Text>
                <Text style={[styles.detailValue, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                  {new Date(selectedTx.created_at).toLocaleString('en-IN')}
                </Text>
              </View>
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
};

export default RideWalletScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  backButton: { marginRight: 12 },
  headerTitle: { fontSize: 19, fontWeight: '800' },
  headerSub: { fontSize: 11, marginTop: 2 },
  headerContent: { paddingHorizontal: 16 },
  greenCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#16a34a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  greenCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  greenCardLabel: { color: '#dcfce7', fontSize: 12, fontWeight: '600', marginBottom: 2 },
  greenCardValue: { color: '#fff', fontSize: 28, fontWeight: '800' },
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, gap: 4 },
  pillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  rechargeBtn: {
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginLeft: 8,
  },
  rechargeBtnText: { color: '#15803d', fontWeight: '800', fontSize: 12, marginLeft: 4 },
  greenCardDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginBottom: 12 },
  greenCardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  greenCardStat: { flex: 1 },
  statLabel: { color: '#dcfce7', fontSize: 11, marginBottom: 2 },
  statValue: { color: '#fff', fontSize: 16, fontWeight: '700' },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.2)', marginHorizontal: 12 },
  lowBalanceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  lowBalanceTitle: { fontSize: 13, fontWeight: '700' },
  lowBalanceSub: { fontSize: 11, marginTop: 2 },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
    gap: 8,
  },
  noteText: { flex: 1, fontSize: 11, lineHeight: 16 },
  filterTabsRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  filterChipText: { fontSize: 12, fontWeight: '600' },
  sectionHeader: { fontSize: 15, fontWeight: '800', marginBottom: 10 },
  txnItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
  },
  txnIconWrap: { width: 38, height: 38, borderRadius: 19, justifyContent: 'center', alignItems: 'center' },
  txnContent: { flex: 1, marginLeft: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txnInfo: { flex: 1, paddingRight: 8 },
  txnRightContent: { alignItems: 'flex-end', justifyContent: 'center' },
  txnItemTitle: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  txnItemSubtitle: { fontSize: 12, marginBottom: 2 },
  txnItemDate: { fontSize: 10 },
  txnItemAmount: { fontSize: 14, fontWeight: '800', marginBottom: 2 },
  txnItemBalance: { fontSize: 10 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  emptyText: { marginTop: 12, fontSize: 14, fontWeight: '500' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  detailSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetTitle: { fontSize: 17, fontWeight: '800' },
  sheetAmount: { fontSize: 28, fontWeight: '800', marginBottom: 14 },
  detailBox: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailLabel: { fontSize: 12, color: '#64748B' },
  detailValue: { fontSize: 12, fontWeight: '700', maxWidth: '62%', textAlign: 'right' },
});
