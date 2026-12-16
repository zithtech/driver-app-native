import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  RefreshControl,
  ScrollView,
  ActivityIndicator,
  Modal,
  TextInput,
  NativeModules,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { HapticFeedbackTypes } from 'react-native-haptic-feedback';
import RazorpayCheckout from 'react-native-razorpay';
import Config from 'react-native-config';
import { useSelector } from 'react-redux';
import { useHaptic } from '../../hooks/useHaptic';
import { RootState } from '../../redux/store';
import {
  useGetRechargePlansQuery,
  useCreateRechargeOrderMutation,
  useVerifyRechargePaymentMutation,
  useLazyGetRechargeStatusQuery,
  useGetRideWalletSummaryQuery,
  useGetAvailablePromosQuery,
  useValidatePromoCodeMutation,
} from '../../service/driverApi';
import { useAppTheme } from '../../context/ThemeContext';
import { useAlert } from '../../context/AlertContext';
import AppStatusBar from '../../Components/AppStatusBar';
import { ms, vs } from '../../lib/scale';
import {
  RechargePlan,
  normalizeRechargePlans,
  normalizeWalletSummary,
  formatINR,
  generateIdempotencyKey,
  extractRazorpayErrorMessage,
  extractRechargeOrderConfig,
  buildSafeRazorpayPrefill,
} from '../../utils/walletUtils';

const RechargePlanScreen: React.FC<any> = ({ navigation }) => {
  const { t } = useTranslation();
  const { isDark, theme } = useAppTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { triggerHaptic } = useHaptic();

  const user = useSelector((state: RootState) => state.userSlice?.user);
  const driverId = user?.driverId || '';

  const {
    data: plansRaw,
    isLoading: isPlansLoading,
    isError: isPlansError,
    refetch: refetchPlans,
  } = useGetRechargePlansQuery();

  const {
    data: walletSummaryRaw,
    refetch: refetchWalletSummary,
  } = useGetRideWalletSummaryQuery(driverId, { skip: !driverId });

  const [createRechargeOrder] = useCreateRechargeOrderMutation();
  const [verifyRechargePayment] = useVerifyRechargePaymentMutation();
  const [triggerGetRechargeStatus] = useLazyGetRechargeStatusQuery();
  const [validatePromoCode, { isLoading: isValidatingPromo }] = useValidatePromoCodeMutation();
  const { data: availablePromosRaw } = useGetAvailablePromosQuery();

  const availablePromos = useMemo(() => {
    const raw = availablePromosRaw?.data || availablePromosRaw || [];
    return Array.isArray(raw) ? raw : [];
  }, [availablePromosRaw]);

  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    bonusAmount: number;
    planId: number | string;
  } | null>(null);

  const plans = useMemo(() => normalizeRechargePlans(plansRaw), [plansRaw]);
  const walletSummary = useMemo(() => normalizeWalletSummary(walletSummaryRaw), [walletSummaryRaw]);

  const [selectedPlanId, setSelectedPlanId] = useState<number | string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMessage, setProcessingMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Pending / Network Recovery Modal State (prevents double-charging when payment succeeded at Razorpay)
  const [pendingRecovery, setPendingRecovery] = useState<{
    visible: boolean;
    orderId: string;
    paymentId: string;
    signature: string;
    plan: RechargePlan | null;
    message: string;
    isRetrying: boolean;
  }>({
    visible: false,
    orderId: '',
    paymentId: '',
    signature: '',
    plan: null,
    message: '',
    isRetrying: false,
  });

  // Ref lock to prevent duplicate taps or concurrent Razorpay launches
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (plans.length > 0 && selectedPlanId === null) {
      const defaultPlan = plans.find((p) => p.recharge_amount === 100) || plans[0];
      setSelectedPlanId(defaultPlan.id);
    }
  }, [plans, selectedPlanId]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[0] || null,
    [plans, selectedPlanId]
  );

  useEffect(() => {
    if (appliedPromo && selectedPlan && appliedPromo.planId !== selectedPlan.id) {
      setAppliedPromo(null);
      setPromoError(null);
    }
  }, [selectedPlan, appliedPromo]);

  const handleApplyPromo = useCallback(
    async (overrideCode?: string) => {
      if (!selectedPlan) return;
      const code = (overrideCode ?? promoInput).trim().toUpperCase();
      if (!code) {
        setPromoError(t('enter_promo_code', 'Please enter a promo code.'));
        return;
      }
      setPromoError(null);
      try {
        const res = await validatePromoCode({
          code,
          amount: selectedPlan.ride_value,
        }).unwrap();
        const result = res?.data || res || {};
        if (!result.isValid) {
          setAppliedPromo(null);
          setPromoError(result.message || t('invalid_promo_code', 'Invalid or expired promo code.'));
          return;
        }
        const bonusAmount = Number(result.discountAmount || 0);
        setPromoInput(code);
        setAppliedPromo({
          code,
          bonusAmount,
          planId: selectedPlan.id,
        });
      } catch (err: any) {
        setAppliedPromo(null);
        setPromoError(err?.data?.message || err?.message || 'Unable to validate promo code.');
      }
    },
    [selectedPlan, promoInput, validatePromoCode, t]
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refetchPlans(), refetchWalletSummary()]);
    setRefreshing(false);
  }, [refetchPlans, refetchWalletSummary]);

  const navigateToSuccess = useCallback(
    (plan: RechargePlan, verifyRes: any, orderId: string, paymentId: string) => {
      const resData = verifyRes?.data || verifyRes || {};
      const paidAmount = Number(resData.actual_payment_amount ?? plan.recharge_amount);
      const bonusRideValue = Number(resData.bonus_ride_value ?? 0);
      const rideValueCredited = Number(
        resData.credited_amount ?? (Number(resData.ride_value ?? plan.ride_value) + bonusRideValue)
      );
      const newBalance = Number(
        resData.available_balance ?? resData.balance ?? walletSummary.available_balance + rideValueCredited
      );
      const txRef = resData.transaction_reference || resData.transaction_id || paymentId;

      navigation.reset({
        index: 1,
        routes: [
          { name: 'DashboardScreen' },
          {
            name: 'RechargeSuccessScreen',
            params: {
              amount: rideValueCredited,
              paidAmount,
              rideValueCredited,
              bonusRideValue,
              promoCode: resData.promo_code || null,
              newBalance,
              planName: plan.plan_name,
              transactionId: paymentId,
              transactionReference: txRef,
              orderId,
              date: new Date().toISOString(),
            },
          },
        ],
      });
    },
    [navigation, walletSummary.available_balance]
  );

  const verifyOrRecoverPayment = useCallback(
    async (plan: RechargePlan, orderId: string, paymentId: string, signature: string) => {
      setProcessingMessage(t('verifying_payment', 'Verifying payment with server...'));
      try {
        const verifyRes = await verifyRechargePayment({
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
        }).unwrap();

        const status = String(verifyRes?.data?.payment_status || verifyRes?.status || 'SUCCESS').toUpperCase();
        const creditStatus = String(verifyRes?.data?.wallet_credit_status || '').toUpperCase();

        if (status === 'PENDING' || creditStatus === 'PENDING') {
          setPendingRecovery({
            visible: true,
            orderId,
            paymentId,
            signature,
            plan,
            message: t(
              'payment_pending_msg',
              'Your payment is being confirmed by the gateway. Tap Check Status to refresh your wallet without paying again.'
            ),
            isRetrying: false,
          });
          return;
        }

        triggerHaptic(HapticFeedbackTypes.notificationSuccess);
        await refetchWalletSummary();
        setPendingRecovery((prev) => ({ ...prev, visible: false }));
        navigateToSuccess(plan, verifyRes, orderId, paymentId);
      } catch (err: any) {
        const httpStatus = err?.status;
        // Network error / 5xx / timeout after Razorpay payment succeeded: never push user to re-pay!
        if (!httpStatus || httpStatus === 'FETCH_ERROR' || httpStatus === 'TIMEOUT_ERROR' || Number(httpStatus) >= 500) {
          setPendingRecovery({
            visible: true,
            orderId,
            paymentId,
            signature,
            plan,
            message: t(
              'network_error_verify_msg',
              'Payment was completed at Razorpay, but we could not reach the server to credit your ride wallet. Tap Retry Verification safely—you will not be charged again.'
            ),
            isRetrying: false,
          });
        } else {
          const errorMsg = extractRazorpayErrorMessage(err);
          navigation.navigate('PaymentFailedScreen', {
            amount: plan.recharge_amount,
            planName: `${plan.plan_name} (${formatINR(plan.ride_value, 0)} Ride Value)`,
            returnScreen: 'RechargePlanScreen',
            transactionId: paymentId,
            errorReason: errorMsg,
          });
        }
      }
    },
    [verifyRechargePayment, refetchWalletSummary, navigateToSuccess, navigation, t, triggerHaptic]
  );

  const handleRetryVerification = async () => {
    if (!pendingRecovery.plan || pendingRecovery.isRetrying) return;
    setPendingRecovery((prev) => ({ ...prev, isRetrying: true }));
    try {
      // First check status endpoint in case webhook already credited
      const statusRes = await triggerGetRechargeStatus(pendingRecovery.orderId).unwrap();
      const sData = statusRes?.data || statusRes || {};
      if (String(sData.wallet_credit_status || '').toUpperCase() === 'CREDITED') {
        await refetchWalletSummary();
        setPendingRecovery((prev) => ({ ...prev, visible: false, isRetrying: false }));
        navigateToSuccess(
          pendingRecovery.plan,
          sData,
          pendingRecovery.orderId,
          pendingRecovery.paymentId
        );
        return;
      }
    } catch {
      // Fall through to full verify retry
    }

    await verifyOrRecoverPayment(
      pendingRecovery.plan,
      pendingRecovery.orderId,
      pendingRecovery.paymentId,
      pendingRecovery.signature
    );
    setPendingRecovery((prev) => ({ ...prev, isRetrying: false }));
  };

  const executeRecharge = async (plan: RechargePlan, isRetry = false) => {
    if (isSubmittingRef.current) return Promise.resolve();
    isSubmittingRef.current = true;
    setIsProcessing(true);
    setProcessingMessage(t('creating_payment_order', 'Creating secure payment order...'));
    triggerHaptic(HapticFeedbackTypes.impactMedium);

    try {
      const idempotencyKey = generateIdempotencyKey('rch');
      const activePromoCode =
        appliedPromo && appliedPromo.planId === plan.id ? appliedPromo.code : undefined;
      const orderRes = await createRechargeOrder({
        plan_id: plan.id,
        idempotency_key: idempotencyKey,
        ...(activePromoCode ? { promo_code: activePromoCode } : {}),
      }).unwrap();

      const orderData = extractRechargeOrderConfig(
        orderRes,
        plan.recharge_amount,
        Config.RAZORPAY_KEY_ID || 'rzp_test_SCjewpaZ96XBWa'
      );

      if (!NativeModules.RNRazorpayCheckout?.open) {
        throw new Error(
          'Razorpay Checkout SDK is unavailable in this build. Please rebuild and reinstall the Android/iOS app.'
        );
      }

      setProcessingMessage(t('opening_razorpay', 'Opening Razorpay Checkout...'));

      const options: Record<string, any> = {
        description: `Wallet Recharge: Pay ₹${plan.recharge_amount} -> Get ₹${plan.ride_value} Ride Value`,
        currency: orderData.currency,
        key: orderData.razorpayKey,
        amount: String(orderData.amountPaise),
        order_id: orderData.orderId,
        name: 'T2drive',
        prefill: buildSafeRazorpayPrefill(user),
        theme: { color: '#16A34A' },
      };

      if (orderData.logoUrl) {
        options.image = orderData.logoUrl;
      }

      if (__DEV__) {
        console.log('[RechargePlan] Opening Razorpay:', {
          orderId: orderData.orderId,
          amountPaise: orderData.amountPaise,
          currency: orderData.currency,
          keyPrefix: orderData.razorpayKey.slice(0, 12),
        });
      }

      const paymentData = await RazorpayCheckout.open(options as any);

      await verifyOrRecoverPayment(
        plan,
        paymentData.razorpay_order_id || orderData.orderId,
        paymentData.razorpay_payment_id || '',
        paymentData.razorpay_signature || ''
      );
      return Promise.resolve();
    } catch (error: any) {
      const errorMsg = extractRazorpayErrorMessage(error);
      if (__DEV__) {
        console.warn('[RechargePlan] Payment failed:', errorMsg, error);
      }
      if (isRetry) {
        return Promise.reject(errorMsg);
      }
      navigation.navigate('PaymentFailedScreen', {
        amount: plan.recharge_amount,
        planName: `${plan.plan_name} (${formatINR(plan.ride_value, 0)} Ride Value)`,
        returnScreen: 'RechargePlanScreen',
        errorReason: errorMsg,
        onRetry: () => executeRecharge(plan, true),
      });
    } finally {
      isSubmittingRef.current = false;
      setIsProcessing(false);
      setProcessingMessage('');
    }
  };

  const handleProceedToPay = () => {
    if (!selectedPlan) {
      showAlert({
        title: t('select_plan', 'Select a Plan'),
        message: t('please_select_recharge_plan', 'Please select a recharge amount to continue.'),
        singleButton: true,
        icon: 'alert-circle-outline',
      });
      return;
    }
    executeRecharge(selectedPlan);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#111827' : '#F8FAFC' }]} edges={['top']}>
      {isFocused && <AppStatusBar backgroundColor="transparent" barStyle={isDark ? 'light-content' : 'dark-content'} />}

      {/* Header */}
      <View style={[styles.header, { borderBottomColor: isDark ? '#1F2937' : '#E2E8F0' }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={isDark ? '#FFFFFF' : '#0F172A'} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
            {t('recharge_ride_wallet', 'Recharge Ride Wallet')}
          </Text>
          <Text style={[styles.headerSub, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
            {t('10x_ride_value_subtitle', 'Get 10x ride value • Never expires')}
          </Text>
        </View>
        <Pressable onPress={() => navigation.navigate('RideWalletScreen')} style={styles.walletPill}>
          <Ionicons name="wallet-outline" size={16} color="#16A34A" />
          <Text style={styles.walletPillText}>{formatINR(walletSummary.available_balance, 0)}</Text>
        </Pressable>
      </View>

      {isPlansLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#16A34A" />
          <Text style={[styles.loadingText, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
            {t('loading_recharge_plans', 'Loading recharge plans...')}
          </Text>
        </View>
      ) : isPlansError ? (
        <View style={styles.centerBox}>
          <Ionicons name="cloud-offline-outline" size={48} color="#EF4444" />
          <Text style={[styles.errorTitle, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
            {t('unable_to_load_plans', 'Unable to load recharge plans')}
          </Text>
          <Pressable style={styles.retryBtn} onPress={() => refetchPlans()}>
            <Text style={styles.retryBtnText}>{t('retry', 'Retry')}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + vs(110) }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#16A34A']} />}
        >
          {/* Current Ride Wallet Banner */}
          <View style={[styles.balanceBanner, { backgroundColor: isDark ? '#1E293B' : '#ECFDF5', borderColor: isDark ? '#334155' : '#A7F3D0' }]}>
            <View style={styles.balanceBannerTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.balanceLabel, { color: isDark ? '#94A3B8' : '#047857' }]}>
                  {t('available_ride_balance', 'Available Ride Balance')}
                </Text>
                <Text style={[styles.balanceValue, { color: isDark ? '#FFFFFF' : '#065F46' }]}>
                  {formatINR(walletSummary.available_balance)}
                </Text>
              </View>
              <View style={[styles.multiplierHeroBadge, { backgroundColor: '#16A34A' }]}>
                <Text style={styles.multiplierHeroNum}>10x</Text>
                <Text style={styles.multiplierHeroLabel}>VALUE</Text>
              </View>
            </View>
            <View style={styles.benefitChipsRow}>
              <View style={styles.benefitChip}>
                <Ionicons name="infinite" size={13} color="#059669" />
                <Text style={styles.benefitChipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('never_expires', 'Never Expires')}
                </Text>
              </View>
              <View style={styles.benefitChip}>
                <Ionicons name="checkmark-done-circle-outline" size={13} color="#059669" />
                <Text style={styles.benefitChipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('deducted_after_ride', 'Deducted after ride')}
                </Text>
              </View>
            </View>
          </View>

          {/* Info Note */}
          <View style={[styles.infoCallout, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF', borderColor: isDark ? '#374151' : '#E2E8F0' }]}>
            <Ionicons name="sparkles" size={18} color="#16A34A" />
            <Text style={[styles.infoCalloutText, { color: isDark ? '#D1D5DB' : '#334155' }]}>
              {selectedPlan
                ? `Recharge ${formatINR(selectedPlan.recharge_amount, 0)} and receive ${formatINR(selectedPlan.ride_value, 0)} ride value.`
                : 'Select a recharge amount to receive 10x ride value.'}
            </Text>
          </View>

          <Text style={[styles.sectionTitle, { color: isDark ? '#F3F4F6' : '#0F172A' }]}>
            {t('select_recharge_amount', 'Select Recharge Amount')}
          </Text>

          {/* Plans List */}
          {plans.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: theme.colors.card }]}>
              <Ionicons name="wallet-outline" size={40} color="#94A3B8" />
              <Text style={[styles.emptyText, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
                {t('no_recharge_plans', 'No recharge plans are currently active.')}
              </Text>
            </View>
          ) : (
            plans.map((plan) => {
              const isSelected = selectedPlan?.id === plan.id;
              return (
                <Pressable
                  key={String(plan.id)}
                  onPress={() => {
                    triggerHaptic(HapticFeedbackTypes.selection);
                    setSelectedPlanId(plan.id);
                  }}
                  style={[
                    styles.planCard,
                    {
                      backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
                      borderColor: isSelected ? '#16A34A' : isDark ? '#374151' : '#E2E8F0',
                      borderWidth: isSelected ? 2 : 1,
                    },
                  ]}
                >
                  <View style={styles.planCardLeft}>
                    <View style={styles.planTitleRow}>
                      <Text style={[styles.payLabel, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
                        {t('you_pay', 'You Pay')}
                      </Text>
                      <View style={styles.multiplierPill}>
                        <Text style={styles.multiplierPillText}>{plan.conversion_multiplier}x Ride Value</Text>
                      </View>
                    </View>
                    <Text style={[styles.payAmount, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                      {formatINR(plan.recharge_amount, 0)}
                    </Text>
                    <Text style={[styles.planNameSub, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
                      {plan.plan_name} • {t('one_time_payment', 'One-time payment')}
                    </Text>
                  </View>

                  <View style={styles.planCardRight}>
                    <Text style={[styles.receiveLabel, { color: isDark ? '#6EE7B7' : '#059669' }]}>
                      {t('ride_wallet_gets', 'Wallet Receives')}
                    </Text>
                    <Text style={[styles.receiveAmount, { color: '#16A34A' }]}>
                      {formatINR(plan.ride_value, 0)}
                    </Text>
                    <View style={styles.radioWrap}>
                      <Ionicons
                        name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={24}
                        color={isSelected ? '#16A34A' : isDark ? '#4B5563' : '#CBD5E1'}
                      />
                    </View>
                  </View>
                </Pressable>
              );
            })
          )}

          {/* Promo / Referral Coupon Bonus Card */}
          {selectedPlan && (
            <View
              style={[
                styles.promoCard,
                {
                  backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                  borderColor: isDark ? '#334155' : '#E2E8F0',
                },
              ]}
            >
              <View style={styles.promoHeaderRow}>
                <Ionicons name="pricetag-outline" size={16} color="#16A34A" />
                <Text style={[styles.promoTitle, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                  {t('apply_promo_bonus', 'Have a Promo or Referral Code?')}
                </Text>
              </View>

              {appliedPromo && appliedPromo.planId === selectedPlan.id ? (
                <View style={styles.appliedPromoBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.appliedPromoCode}>{appliedPromo.code} Applied</Text>
                    <Text style={styles.appliedPromoSub}>
                      +{formatINR(appliedPromo.bonusAmount, 0)} extra Ride Value will be credited
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setAppliedPromo(null);
                      setPromoInput('');
                      setPromoError(null);
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.removePromoText}>{t('remove', 'Remove')}</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <View style={styles.promoInputRow}>
                    <TextInput
                      value={promoInput}
                      onChangeText={(txt) => {
                        setPromoInput(txt.toUpperCase());
                        if (promoError) setPromoError(null);
                      }}
                      placeholder={t('enter_promo_placeholder', 'Enter promo or reward code')}
                      placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                      autoCapitalize="characters"
                      style={[
                        styles.promoInput,
                        {
                          color: isDark ? '#FFFFFF' : '#0F172A',
                          backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                          borderColor: isDark ? '#334155' : '#CBD5E1',
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => handleApplyPromo()}
                      disabled={isValidatingPromo}
                      style={styles.applyPromoBtn}
                    >
                      {isValidatingPromo ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.applyPromoBtnText}>{t('apply', 'Apply')}</Text>
                      )}
                    </Pressable>
                  </View>

                  {promoError && <Text style={styles.promoErrorText}>{promoError}</Text>}

                  {availablePromos.length > 0 && (
                    <View style={styles.availablePromosWrap}>
                      {availablePromos.slice(0, 4).map((p: any) => (
                        <Pressable
                          key={p.id || p.code}
                          onPress={() => handleApplyPromo(p.code)}
                          style={[
                            styles.promoChip,
                            {
                              backgroundColor: isDark ? '#0F172A' : '#F0FDF4',
                              borderColor: isDark ? '#334155' : '#BBF7D0',
                            },
                          ]}
                        >
                          <Text style={styles.promoChipCode}>{p.code}</Text>
                          <Text style={styles.promoChipVal}>
                            {p.discount_type === 'percentage'
                              ? `+${Number(p.discount_value)}%`
                              : `+₹${Number(p.discount_value)}`}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </>
              )}
            </View>
          )}

          {/* Rules / Transparency Box */}
          <View style={[styles.rulesBox, { backgroundColor: isDark ? '#1F2937' : '#F1F5F9' }]}>
            <Text style={[styles.rulesHeader, { color: isDark ? '#E5E7EB' : '#1E293B' }]}>
              {t('ride_wallet_policy_title', 'How Ride Wallet Works')}
            </Text>
            <Text style={[styles.ruleItem, { color: isDark ? '#9CA3AF' : '#475569' }]}>
              • Credited ride value never expires and has no auto-renewal or recurring charges.
            </Text>
            <Text style={[styles.ruleItem, { color: isDark ? '#9CA3AF' : '#475569' }]}>
              • Ride charges are deducted only after successful ride completion.
            </Text>
            <Text style={[styles.ruleItem, { color: isDark ? '#9CA3AF' : '#475569' }]}>
              • Recharges are non-refundable and maintained separately from cash payment records.
            </Text>
          </View>
        </ScrollView>
      )}

      {/* Bottom Sticky Pay Bar */}
      {selectedPlan && !isPlansLoading && !isPlansError && (
        <View
          style={[
            styles.bottomBar,
            {
              paddingBottom: Math.max(insets.bottom, 16),
              backgroundColor: isDark ? '#111827' : '#FFFFFF',
              borderTopColor: isDark ? '#1F2937' : '#E2E8F0',
            },
          ]}
        >
          <View style={styles.bottomSummary}>
            <Text style={[styles.bottomPayLabel, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
              Pay {formatINR(selectedPlan.recharge_amount, 0)}
            </Text>
            <Text style={styles.bottomReceiveLabel}>
              Get {formatINR(
                selectedPlan.ride_value +
                  (appliedPromo && appliedPromo.planId === selectedPlan.id
                    ? appliedPromo.bonusAmount
                    : 0),
                0
              )}{' '}
              Ride Value
              {appliedPromo && appliedPromo.planId === selectedPlan.id ? ' (incl. bonus)' : ''}
            </Text>
          </View>

          <Pressable
            onPress={handleProceedToPay}
            disabled={isProcessing}
            style={({ pressed }) => [
              styles.payButton,
              (pressed || isProcessing) && { opacity: 0.85 },
            ]}
          >
            {isProcessing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="shield-checkmark-outline" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.payButtonText}>
                  {t('recharge_now', 'Recharge')} {formatINR(selectedPlan.recharge_amount, 0)}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      )}

      {/* Processing Overlay */}
      {isProcessing && (
        <Modal visible transparent animationType="fade">
          <View style={styles.processingOverlay}>
            <View style={[styles.processingCard, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }]}>
              <ActivityIndicator size="large" color="#16A34A" />
              <Text style={[styles.processingText, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                {processingMessage || t('processing_recharge', 'Processing recharge...')}
              </Text>
            </View>
          </View>
        </Modal>
      )}

      {/* Pending / Network Verification Recovery Modal */}
      <Modal visible={pendingRecovery.visible} transparent animationType="fade">
        <View style={styles.processingOverlay}>
          <View style={[styles.recoveryCard, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }]}>
            <View style={styles.recoveryIconWrap}>
              <Ionicons name="time-outline" size={32} color="#D97706" />
            </View>
            <Text style={[styles.recoveryTitle, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
              {t('verification_pending', 'Verification Pending')}
            </Text>
            <Text style={[styles.recoveryMessage, { color: isDark ? '#9CA3AF' : '#475569' }]}>
              {pendingRecovery.message}
            </Text>
            <Pressable
              style={styles.recoveryBtn}
              onPress={handleRetryVerification}
              disabled={pendingRecovery.isRetrying}
            >
              {pendingRecovery.isRetrying ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.recoveryBtnText}>{t('retry_verification', 'Check Status & Verify')}</Text>
              )}
            </Pressable>
            <Pressable
              style={styles.recoverySecondaryBtn}
              onPress={() => {
                setPendingRecovery((prev) => ({ ...prev, visible: false }));
                navigation.navigate('RideWalletScreen');
              }}
            >
              <Text style={[styles.recoverySecondaryText, { color: isDark ? '#D1D5DB' : '#475569' }]}>
                {t('go_to_ride_wallet', 'Go to Ride Wallet')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default RechargePlanScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ms(16),
    paddingVertical: vs(12),
    borderBottomWidth: 1,
  },
  backBtn: { marginRight: ms(12), padding: ms(4) },
  headerTitle: { fontSize: ms(18), fontWeight: '800' },
  headerSub: { fontSize: ms(12), marginTop: 2 },
  walletPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: ms(10),
    paddingVertical: vs(6),
    borderRadius: ms(20),
    gap: ms(5),
  },
  walletPillText: { fontSize: ms(12), fontWeight: '700', color: '#15803D' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: ms(24), gap: vs(12) },
  loadingText: { fontSize: ms(14), fontWeight: '500' },
  errorTitle: { fontSize: ms(16), fontWeight: '700', textAlign: 'center' },
  retryBtn: {
    backgroundColor: '#16A34A',
    paddingHorizontal: ms(20),
    paddingVertical: vs(10),
    borderRadius: ms(10),
  },
  retryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: ms(14) },
  scrollContent: { padding: ms(16) },
  balanceBanner: {
    padding: ms(16),
    borderRadius: ms(16),
    borderWidth: 1,
    marginBottom: vs(12),
  },
  balanceBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  balanceLabel: { fontSize: ms(12), fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  balanceValue: { fontSize: ms(28), fontWeight: '800', marginTop: vs(2) },
  benefitChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: ms(8),
    marginTop: vs(10),
  },
  benefitChip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: ms(8),
    paddingVertical: vs(4),
    borderRadius: ms(8),
    gap: ms(4),
  },
  benefitChipText: { fontSize: ms(11), fontWeight: '600', color: '#059669', flexShrink: 1 },
  multiplierHeroBadge: {
    width: ms(62),
    height: ms(62),
    borderRadius: ms(16),
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: ms(12),
  },
  multiplierHeroNum: { color: '#FFFFFF', fontSize: ms(20), fontWeight: '900' },
  multiplierHeroLabel: { color: '#DCFCE7', fontSize: ms(9), fontWeight: '800', letterSpacing: 1 },
  infoCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: ms(12),
    borderRadius: ms(12),
    borderWidth: 1,
    marginBottom: vs(16),
    gap: ms(10),
  },
  infoCalloutText: { flex: 1, fontSize: ms(13), fontWeight: '600', lineHeight: ms(18) },
  sectionTitle: { fontSize: ms(15), fontWeight: '800', marginBottom: vs(10) },
  emptyCard: {
    padding: ms(24),
    borderRadius: ms(16),
    alignItems: 'center',
    gap: vs(8),
  },
  emptyText: { fontSize: ms(14), textAlign: 'center' },
  planCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: ms(16),
    borderRadius: ms(16),
    marginBottom: vs(12),
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  planCardLeft: { flex: 1, paddingRight: ms(12) },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', gap: ms(8), marginBottom: vs(4) },
  payLabel: { fontSize: ms(11), fontWeight: '600', textTransform: 'uppercase' },
  multiplierPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: ms(8),
    paddingVertical: vs(2),
    borderRadius: ms(6),
  },
  multiplierPillText: { fontSize: ms(10), fontWeight: '800', color: '#15803D' },
  payAmount: { fontSize: ms(22), fontWeight: '800' },
  planNameSub: { fontSize: ms(12), marginTop: vs(2) },
  planCardRight: { alignItems: 'flex-end' },
  receiveLabel: { fontSize: ms(11), fontWeight: '600' },
  receiveAmount: { fontSize: ms(20), fontWeight: '800', marginTop: vs(2) },
  radioWrap: { marginTop: vs(6) },
  rulesBox: {
    padding: ms(14),
    borderRadius: ms(12),
    marginTop: vs(6),
    gap: vs(6),
  },
  rulesHeader: { fontSize: ms(13), fontWeight: '700', marginBottom: vs(2) },
  ruleItem: { fontSize: ms(12), lineHeight: ms(17) },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: ms(16),
    paddingTop: vs(12),
    borderTopWidth: 1,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  bottomSummary: { flex: 1, paddingRight: ms(12) },
  bottomPayLabel: { fontSize: ms(12), fontWeight: '600' },
  bottomReceiveLabel: { fontSize: ms(14), fontWeight: '800', color: '#16A34A', marginTop: 2 },
  payButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#16A34A',
    paddingHorizontal: ms(20),
    paddingVertical: vs(13),
    borderRadius: ms(12),
    minWidth: ms(150),
  },
  payButtonText: { color: '#FFFFFF', fontSize: ms(14), fontWeight: '800' },
  processingOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: ms(24),
  },
  processingCard: {
    borderRadius: ms(16),
    padding: ms(24),
    alignItems: 'center',
    gap: vs(12),
    minWidth: ms(220),
  },
  processingText: { fontSize: ms(14), fontWeight: '600', textAlign: 'center' },
  recoveryCard: {
    width: '100%',
    borderRadius: ms(20),
    padding: ms(22),
    alignItems: 'center',
  },
  recoveryIconWrap: {
    width: ms(56),
    height: ms(56),
    borderRadius: ms(28),
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: vs(12),
  },
  recoveryTitle: { fontSize: ms(18), fontWeight: '800', marginBottom: vs(8) },
  recoveryMessage: { fontSize: ms(13), textAlign: 'center', lineHeight: ms(19), marginBottom: vs(18) },
  recoveryBtn: {
    width: '100%',
    backgroundColor: '#16A34A',
    paddingVertical: vs(13),
    borderRadius: ms(12),
    alignItems: 'center',
    marginBottom: vs(10),
  },
  recoveryBtnText: { color: '#FFFFFF', fontSize: ms(14), fontWeight: '800' },
  recoverySecondaryBtn: { paddingVertical: vs(8) },
  recoverySecondaryText: { fontSize: ms(13), fontWeight: '600' },
  promoCard: {
    borderRadius: ms(14),
    borderWidth: 1,
    padding: ms(14),
    marginTop: vs(8),
  },
  promoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
    marginBottom: vs(10),
  },
  promoTitle: { fontSize: ms(13), fontWeight: '700' },
  promoInputRow: { flexDirection: 'row', gap: ms(8), alignItems: 'center' },
  promoInput: {
    flex: 1,
    height: vs(40),
    borderWidth: 1,
    borderRadius: ms(10),
    paddingHorizontal: ms(12),
    fontSize: ms(13),
    fontWeight: '700',
  },
  applyPromoBtn: {
    height: vs(40),
    paddingHorizontal: ms(16),
    borderRadius: ms(10),
    backgroundColor: '#16A34A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyPromoBtnText: { color: '#FFFFFF', fontSize: ms(13), fontWeight: '700' },
  promoErrorText: { color: '#EF4444', fontSize: ms(12), marginTop: vs(6), fontWeight: '600' },
  availablePromosWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ms(8),
    marginTop: vs(10),
  },
  promoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
    paddingHorizontal: ms(10),
    paddingVertical: vs(5),
    borderRadius: ms(20),
    borderWidth: 1,
  },
  promoChipCode: { fontSize: ms(11), fontWeight: '800', color: '#15803D' },
  promoChipVal: { fontSize: ms(11), fontWeight: '700', color: '#16A34A' },
  appliedPromoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: ms(10),
    padding: ms(10),
  },
  appliedPromoCode: { fontSize: ms(13), fontWeight: '800', color: '#065F46' },
  appliedPromoSub: { fontSize: ms(12), fontWeight: '600', color: '#059669', marginTop: 2 },
  removePromoText: { fontSize: ms(12), fontWeight: '700', color: '#EF4444' },
});
