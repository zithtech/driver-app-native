import { useMemo, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { RootState } from '../redux/store';
import { useGetRideWalletSummaryQuery } from '../service/driverApi';
import { useAlert } from '../context/AlertContext';
import { formatINR, normalizeWalletSummary } from '../utils/walletUtils';

export const useRideWallet = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { showAlert } = useAlert();
  const user = useSelector((state: RootState) => state.userSlice?.user);
  const driverId = user?.driverId || '';

  const {
    data: summaryResult,
    isLoading,
    isFetching,
    refetch,
  } = useGetRideWalletSummaryQuery(driverId, { skip: !driverId });

  const summary = useMemo(() => {
    if (summaryResult) {
      return normalizeWalletSummary(summaryResult);
    }
    return normalizeWalletSummary({
      available_balance: user?.ride_wallet?.available_balance ?? user?.wallet_balance ?? 0,
      total_credited: user?.ride_wallet?.total_credited ?? 0,
      total_deducted: user?.ride_wallet?.total_deducted ?? 0,
      low_balance_threshold: user?.ride_wallet?.low_balance_threshold,
      min_required_balance: user?.ride_wallet?.min_required_balance,
      last_recharge_at: user?.ride_wallet?.last_recharge_at ?? null,
    });
  }, [summaryResult, user]);

  const isLowBalance = summary.available_balance <= summary.low_balance_threshold;
  const hasSufficientBalance = summary.available_balance >= summary.min_required_balance;

  const ensureRideEligibility = useCallback(
    (onEligible?: () => void): boolean => {
      if (!hasSufficientBalance) {
        showAlert({
          title: t('insufficient_wallet_balance_title', 'Insufficient Ride Balance'),
          message: t(
            'insufficient_wallet_balance_msg',
            `Your available ride balance (${formatINR(summary.available_balance)}) is insufficient. Recharge now to receive 10x ride value.`
          ),
          icon: 'wallet-outline',
          singleButton: false,
          confirmText: t('recharge_now', 'Recharge Now'),
          cancelText: t('cancel', 'Cancel'),
          onConfirm: () => navigation.navigate('RechargePlanScreen'),
        });
        return false;
      }
      if (onEligible) onEligible();
      return true;
    },
    [hasSufficientBalance, summary.available_balance, showAlert, t, navigation]
  );

  return {
    summary,
    availableBalance: summary.available_balance,
    isLowBalance,
    hasSufficientBalance,
    isLoading,
    isFetching,
    refetch,
    ensureRideEligibility,
  };
};
