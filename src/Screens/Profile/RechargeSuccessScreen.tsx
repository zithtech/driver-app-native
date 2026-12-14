import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, StatusBar, BackHandler, ScrollView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import moment from 'moment';
import RNPrint from 'react-native-print';
import { SuccessIcon } from '../../assets/svg';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import { formatINR } from '../../utils/walletUtils';

const BG_COLOR = '#F9FAFB';
const GREEN_PRIMARY = '#16A34A';
const TEXT_DARK = '#0F172A';
const TEXT_MUTED = '#64748B';
const CARD_BG = '#FFFFFF';
const BORDER_COLOR = '#E2E8F0';

const RechargeSuccessScreen = ({ route, navigation }: any) => {
  const insets = useSafeAreaInsets();

  const {
    amount = 0,
    paidAmount,
    rideValueCredited,
    bonusRideValue = 0,
    promoCode = null,
    newBalance,
    planName,
    transactionId = '',
    transactionReference = '',
    orderId = '',
    date = new Date().toISOString(),
  } = route.params || {};

  const user = useSelector((state: RootState) => state.userSlice?.user);

  const creditedAmount = Number(rideValueCredited ?? amount ?? 0);
  const actualPaid = paidAmount !== undefined ? Number(paidAmount) : null;
  const updatedBalance = newBalance !== undefined ? Number(newBalance) : null;

  const scaleAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 40,
        friction: 5,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scaleAnim, fadeAnim, slideAnim]);

  useEffect(() => {
    const backAction = () => {
      navigation.replace('RideWalletScreen');
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [navigation]);

  const handleShareReceipt = async () => {
    try {
      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <style>
            body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; padding: 40px; color: #333; }
            .header { text-align: center; margin-bottom: 32px; border-bottom: 2px solid #eee; padding-bottom: 20px; }
            .logo { font-size: 34px; font-weight: 800; color: #16A34A; letter-spacing: -1px; }
            .title { font-size: 14px; color: #64748B; margin-top: 8px; text-transform: uppercase; letter-spacing: 2px; }
            .content { width: 100%; max-width: 600px; margin: 0 auto; }
            .row { display: flex; justify-content: space-between; border-bottom: 1px solid #f0f0f0; padding: 14px 0; font-size: 15px; }
            .label { font-weight: 500; color: #64748B; }
            .value { font-weight: 700; color: #0F172A; text-align: right; }
            .amount-row { font-size: 18px; border-bottom: 2px solid #333; margin-top: 16px; }
            .amount-row .value { color: #16A34A; font-size: 24px; }
            .footer { text-align: center; margin-top: 48px; color: #94A3B8; font-size: 13px; line-height: 1.6; }
            .badge { background: #16A34A; color: white; padding: 5px 12px; border-radius: 20px; font-size: 11px; font-weight: bold; text-transform: uppercase; }
          </style>
        </head>
        <body>
          <div class="content">
            <div class="header">
              <div class="logo">T2drive</div>
              <div class="title">Ride Wallet Recharge Receipt</div>
            </div>
            <div class="row" style="border: none;">
              <span class="label">Status</span>
              <span class="value"><span class="badge">Credited</span></span>
            </div>
            <div class="row">
              <span class="label">Date</span>
              <span class="value">${moment(date).format('MMM D, YYYY, h:mm A')}</span>
            </div>
            <div class="row">
              <span class="label">Reference ID</span>
              <span class="value">${transactionReference || transactionId || 'N/A'}</span>
            </div>
            <div class="row">
              <span class="label">Payment ID</span>
              <span class="value">${transactionId || 'N/A'}</span>
            </div>
            <div class="row">
              <span class="label">Order ID</span>
              <span class="value">${orderId || 'N/A'}</span>
            </div>
            <div class="row">
              <span class="label">Driver</span>
              <span class="value">${user?.full_name || 'Driver'}<br><span style="font-size:13px; color:#666; font-weight: 500;">${user?.phone_number || ''}</span></span>
            </div>
            ${planName ? `<div class="row"><span class="label">Recharge Plan</span><span class="value">${planName}</span></div>` : ''}
            ${actualPaid !== null ? `<div class="row"><span class="label">Actual Amount Paid</span><span class="value">${formatINR(actualPaid)}</span></div>` : ''}
            <div class="row amount-row">
              <span class="label" style="color: #0F172A; align-self: center;">Ride Value Credited</span>
              <span class="value">+${formatINR(creditedAmount)}</span>
            </div>
            ${updatedBalance !== null ? `<div class="row"><span class="label">Available Ride Balance</span><span class="value">${formatINR(updatedBalance)}</span></div>` : ''}
            <div class="footer">
              Your credited ride value never expires and is deducted only after completed rides.<br>
              This is a computer generated receipt.
            </div>
          </div>
        </body>
        </html>
      `;

      await RNPrint.print({
        html: htmlContent,
        jobName: `T2drive_Recharge_Receipt_${transactionReference || transactionId || 'Recharge'}`,
      });
    } catch (error) {
      console.log('Print dismissed or failed', error);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) }]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[styles.animationContainer, { transform: [{ scale: scaleAnim }] }]}>
          <SuccessIcon width={110} height={110} />
        </Animated.View>

        <Animated.View style={[styles.headerTexts, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
          <Text style={styles.title}>Recharge successful!</Text>
          <Text style={styles.subtitle}>
            Your ride wallet has been credited with 10x ride value. This balance never expires.
          </Text>
        </Animated.View>

        <Animated.View style={[styles.card, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
          <View style={styles.cardHeader}>
            <Ionicons name="receipt-outline" size={18} color={TEXT_MUTED} />
            <Text style={styles.cardHeaderTitle}>Recharge summary</Text>
          </View>
          <View style={styles.divider} />

          <View style={styles.amountSection}>
            <Text style={styles.amountLabel}>Ride value credited</Text>
            <Text style={styles.amountValue}>+{formatINR(creditedAmount)}</Text>
            {Number(bonusRideValue) > 0 && (
              <Text style={{ fontSize: 12, color: GREEN_PRIMARY, fontWeight: '700', marginTop: 4 }}>
                Includes +{formatINR(Number(bonusRideValue))} Promo Bonus{promoCode ? ` (${promoCode})` : ''}
              </Text>
            )}
            {actualPaid !== null && (
              <View style={styles.paidPill}>
                <Text style={styles.paidPillText}>Actual Payment: {formatINR(actualPaid)}</Text>
              </View>
            )}
          </View>

          <View style={styles.detailsList}>
            {updatedBalance !== null && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Available Ride Balance</Text>
                <Text style={[styles.detailValue, { color: GREEN_PRIMARY, fontWeight: '800' }]}>
                  {formatINR(updatedBalance)}
                </Text>
              </View>
            )}
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Reference ID</Text>
              <Text style={styles.detailValue} selectable>{transactionReference || transactionId || 'N/A'}</Text>
            </View>
            {!!transactionId && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Payment ID</Text>
                <Text style={styles.detailValue} selectable>{transactionId}</Text>
              </View>
            )}
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Date & time</Text>
              <Text style={styles.detailValue}>{moment(date).format('MMM D, YYYY, h:mm A')}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Payment method</Text>
              <Text style={styles.detailValue}>Razorpay (One-Time)</Text>
            </View>
          </View>
        </Animated.View>

        <Animated.View style={[styles.actions, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
          <Pressable
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
            onPress={() => navigation.replace('RideWalletScreen')}
          >
            <Ionicons name="wallet-outline" size={20} color="#FFF" style={{ marginRight: 8 }} />
            <Text style={styles.primaryBtnText}>View Ride Wallet</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.7 }]}
            onPress={handleShareReceipt}
          >
            <Ionicons name="download-outline" size={20} color={TEXT_DARK} style={{ marginRight: 8 }} />
            <Text style={styles.secondaryBtnText}>Download receipt</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
};

export default RechargeSuccessScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG_COLOR },
  content: { paddingHorizontal: 20, paddingTop: 16 },
  animationContainer: { alignItems: 'center', marginBottom: 12 },
  headerTexts: { alignItems: 'center', marginBottom: 20 },
  title: { fontSize: 22, fontWeight: '800', color: TEXT_DARK, marginBottom: 8 },
  subtitle: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center', lineHeight: 20, paddingHorizontal: 12 },
  card: {
    backgroundColor: CARD_BG,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER_COLOR,
    marginBottom: 16,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  cardHeaderTitle: { marginLeft: 8, fontSize: 14, color: TEXT_MUTED, fontWeight: '600' },
  divider: { height: 1, backgroundColor: BORDER_COLOR, marginBottom: 16 },
  amountSection: { alignItems: 'center', marginBottom: 20 },
  amountLabel: { fontSize: 13, color: TEXT_MUTED, fontWeight: '500', marginBottom: 4 },
  amountValue: { fontSize: 30, fontWeight: '800', color: GREEN_PRIMARY, letterSpacing: -0.5 },
  paidPill: {
    marginTop: 8,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  paidPillText: { fontSize: 12, fontWeight: '600', color: TEXT_DARK },
  detailsList: { gap: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailLabel: { fontSize: 13, color: TEXT_MUTED },
  detailValue: { fontSize: 13, color: TEXT_DARK, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  actions: { gap: 12 },
  primaryBtn: {
    flexDirection: 'row',
    backgroundColor: GREEN_PRIMARY,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER_COLOR,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: TEXT_DARK, fontSize: 15, fontWeight: '700' },
});
