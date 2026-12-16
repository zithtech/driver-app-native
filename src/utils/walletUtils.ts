/**
 * Shared Ride Wallet types, response normalizers, and formatting helpers.
 * Keeps actual recharge payment records distinct from 10x ride-value wallet balances.
 */

export interface RechargePlan {
  id: number | string;
  plan_name: string;
  recharge_amount: number;
  ride_value: number;
  conversion_multiplier: number;
  is_active: boolean;
  display_order: number;
  description?: string;
}

export interface WalletSummary {
  available_balance: number;
  total_credited: number;
  total_deducted: number;
  low_balance_threshold: number;
  min_required_balance: number;
  last_recharge_at: string | null;
}

export type WalletTransactionType = 'CREDIT' | 'DEBIT' | 'ADJUSTMENT';
export type WalletTransactionSource =
  | 'RECHARGE'
  | 'COMPLETED_RIDE'
  | 'ADMIN_ADJUSTMENT'
  | 'REFERRAL_REWARD'
  | 'PROMO_BONUS';

export interface NormalizedWalletTransaction {
  id: string;
  transaction_reference: string;
  transaction_type: WalletTransactionType;
  source: WalletTransactionSource | string;
  amount: number;
  signed_amount: number;
  balance_before: number | null;
  balance_after: number | null;
  payment_reference: string | null;
  ride_id: string | null;
  actual_payment_amount: number | null;
  status: string;
  description: string;
  title: string;
  subtitle: string;
  created_at: string;
  raw?: any;
}

export const DEFAULT_LOW_BALANCE_THRESHOLD = 100;
export const DEFAULT_MIN_REQUIRED_BALANCE = 1;

const toFiniteNumber = (val: any, fallback = 0): number => {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

const toNullableNumber = (val: any): number | null => {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
};

export const formatINR = (amount: number, decimals = 2): string => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
};

export const generateIdempotencyKey = (prefix = 'rch'): string => {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
};

export const normalizeRechargePlans = (raw: any): RechargePlan[] => {
  const list = raw?.data?.plans || raw?.plans || raw?.data || raw;
  if (!Array.isArray(list)) return [];

  return list
    .map((p: any, idx: number): RechargePlan => {
      const rechargeAmount = toFiniteNumber(p.recharge_amount ?? p.amount ?? p.price, 0);
      const multiplier = toFiniteNumber(p.conversion_multiplier ?? p.multiplier, 10);
      const rideValue = toFiniteNumber(p.ride_value, rechargeAmount * multiplier);
      return {
        id: p.id ?? idx + 1,
        plan_name: p.plan_name || p.name || `₹${rechargeAmount} Recharge`,
        recharge_amount: rechargeAmount,
        ride_value: rideValue,
        conversion_multiplier: multiplier > 0 ? multiplier : 10,
        is_active: p.is_active !== false,
        display_order: toFiniteNumber(p.display_order, idx + 1),
        description: p.description,
      };
    })
    .filter((p) => p.is_active && p.recharge_amount > 0 && p.ride_value > 0)
    .sort((a, b) => a.display_order - b.display_order || a.recharge_amount - b.recharge_amount);
};

export const normalizeWalletSummary = (raw: any): WalletSummary => {
  const d = raw?.data?.wallet || raw?.data || raw || {};
  const available = toFiniteNumber(
    d.available_balance ?? d.balance ?? d.wallet_balance ?? d.ride_balance,
    0
  );
  return {
    available_balance: Math.max(0, available),
    total_credited: toFiniteNumber(d.total_credited ?? d.totalRecharged ?? d.total_recharged, 0),
    total_deducted: toFiniteNumber(d.total_deducted ?? d.totalUsed ?? d.total_used ?? d.used_balance, 0),
    low_balance_threshold: toFiniteNumber(d.low_balance_threshold, DEFAULT_LOW_BALANCE_THRESHOLD),
    min_required_balance: toFiniteNumber(d.min_required_balance, DEFAULT_MIN_REQUIRED_BALANCE),
    last_recharge_at: d.last_recharge_at || d.lastRechargeAt || null,
  };
};

export const normalizeWalletTransaction = (item: any, index = 0): NormalizedWalletTransaction => {
  const rawType = String(item?.transaction_type || item?.type || '').toUpperCase();
  const rawSource = String(item?.source || '').toUpperCase();
  const rawAmt = toFiniteNumber(item?.amount, 0);

  let txType: WalletTransactionType = 'CREDIT';
  if (rawType === 'DEBIT' || rawType === 'DEDUCTION' || rawAmt < 0) {
    txType = 'DEBIT';
  } else if (rawType === 'ADJUSTMENT') {
    txType = rawAmt < 0 ? 'DEBIT' : 'ADJUSTMENT';
  } else {
    txType = 'CREDIT';
  }

  let source: WalletTransactionSource | string = rawSource;
  if (!source) {
    if (txType === 'DEBIT' || item?.ride_id) {
      source = 'COMPLETED_RIDE';
    } else if (txType === 'ADJUSTMENT') {
      source = 'ADMIN_ADJUSTMENT';
    } else {
      source = 'RECHARGE';
    }
  }

  const absAmount = Math.abs(rawAmt);
  const signedAmount = txType === 'DEBIT' ? -absAmount : rawAmt >= 0 ? absAmount : rawAmt;

  let defaultTitle = 'Wallet Transaction';
  if (source === 'RECHARGE') defaultTitle = 'Wallet Recharge (10x Value)';
  else if (source === 'COMPLETED_RIDE') defaultTitle = 'Completed Ride Deduction';
  else if (source === 'ADMIN_ADJUSTMENT') defaultTitle = 'Admin Wallet Adjustment';
  else if (source === 'REFERRAL_REWARD') defaultTitle = 'Referral Ride Bonus';
  else if (source === 'PROMO_BONUS') defaultTitle = 'Promo Bonus Credit';

  const txRef =
    item?.transaction_reference ||
    item?.reference_id ||
    item?.id?.toString() ||
    `TXN-${index + 1}`;

  const createdAt = item?.created_at || item?.createdAt || item?.date || new Date().toISOString();
  const status = String(item?.status || 'SUCCESS').toUpperCase();
  const actualPaid = toNullableNumber(item?.actual_payment_amount ?? item?.paid_amount);

  let subtitle = item?.description || '';
  if (!subtitle) {
    if (source === 'RECHARGE' && actualPaid !== null) {
      subtitle = `Paid ${formatINR(actualPaid, 0)} • Credited ${formatINR(absAmount, 0)}`;
    } else if (source === 'COMPLETED_RIDE' && item?.ride_id) {
      subtitle = `Ride #${item.ride_id}`;
    } else {
      subtitle = `Ref: ${txRef}`;
    }
  }

  return {
    id: String(item?.id ?? txRef),
    transaction_reference: String(txRef),
    transaction_type: txType,
    source,
    amount: absAmount,
    signed_amount: signedAmount,
    balance_before: toNullableNumber(item?.balance_before),
    balance_after: toNullableNumber(item?.balance_after ?? item?.closingBalance),
    payment_reference: item?.payment_reference || item?.razorpay_payment_id || null,
    ride_id: item?.ride_id ? String(item.ride_id) : null,
    actual_payment_amount: actualPaid,
    status,
    description: item?.description || defaultTitle,
    title: item?.title || defaultTitle,
    subtitle,
    created_at: createdAt,
    raw: item,
  };
};

export const normalizeWalletTransactions = (raw: any): NormalizedWalletTransaction[] => {
  const list = raw?.data?.transactions || raw?.transactions || raw?.data || raw;
  if (!Array.isArray(list)) return [];
  return list.map((item, idx) => normalizeWalletTransaction(item, idx));
};

export const extractRazorpayErrorMessage = (error: any): string => {
  let errorMsg = 'Payment cancelled or failed';
  try {
    let parsedError = error;
    if (typeof error === 'string') {
      try {
        parsedError = JSON.parse(error);
      } catch {
        // plain string error
      }
    }

    if (parsedError?.error?.description && parsedError.error.description !== 'undefined') {
      errorMsg = parsedError.error.description;
    } else if (parsedError?.error?.reason) {
      const reason = String(parsedError.error.reason).replace(/_/g, ' ');
      errorMsg = reason.charAt(0).toUpperCase() + reason.slice(1);
    } else if (parsedError?.data?.message) {
      errorMsg = parsedError.data.message;
    } else if (typeof parsedError?.data?.error === 'string' && parsedError.data.error.trim()) {
      errorMsg = parsedError.data.error;
    } else if (typeof parsedError?.error === 'string' && parsedError.error.trim()) {
      errorMsg = parsedError.error;
    } else if (parsedError?.description && parsedError.description !== 'undefined') {
      errorMsg = parsedError.description;
    } else if (parsedError?.message) {
      errorMsg = parsedError.message;
    } else if (typeof error === 'string' && !error.includes('{"error":')) {
      errorMsg = error;
    }
  } catch {
    // fallback to default
  }
  return errorMsg;
};

export interface NormalizedRazorpayOrder {
  orderId: string;
  amountPaise: number;
  currency: string;
  razorpayKey: string;
  logoUrl?: string;
}

/**
 * Normalizes order creation payloads across backend response shapes so RazorpayCheckout
 * receives a valid Razorpay order_id (not a DB integer PK), paise amount (not rupees),
 * and matching merchant key.
 */
export const extractRechargeOrderConfig = (
  orderRes: any,
  fallbackAmountRupees: number,
  fallbackKey: string
): NormalizedRazorpayOrder => {
  if (orderRes?.success === false) {
    throw new Error(orderRes?.message || 'Unable to initialize payment order.');
  }

  const orderData = orderRes?.data?.order || orderRes?.data || orderRes?.order || orderRes || {};
  const outerData = orderRes?.data || orderRes || {};

  if (orderData?.success === false) {
    throw new Error(orderData?.message || 'Unable to initialize payment order.');
  }

  const candidateIds = [
    orderData.razorpay_order_id,
    orderData.order_id,
    orderData.gateway_order_id,
    orderData.razorpayOrderId,
    orderData.orderId,
    outerData.razorpay_order_id,
    outerData.order_id,
    outerData.gateway_order_id,
    typeof orderData.id === 'string' ? orderData.id : undefined,
  ];

  const rawOrderId = candidateIds.find(
    (val) => typeof val === 'string' && val.trim().length > 0
  );

  if (!rawOrderId) {
    if (typeof orderData.id === 'number') {
      throw new Error('Server returned an internal order ID instead of a Razorpay order_id.');
    }
    throw new Error(orderRes?.message || 'Unable to initialize payment order. Missing order_id.');
  }

  const expectedPaise = Math.max(100, Math.round(fallbackAmountRupees * 100));
  const rawPaise = toNullableNumber(orderData.amount_paise ?? outerData.amount_paise);
  const rawGenericAmount = toNullableNumber(orderData.amount ?? outerData.amount);

  let amountPaise = expectedPaise;
  if (rawPaise !== null && rawPaise > 0) {
    amountPaise = Math.round(rawPaise);
  } else if (rawGenericAmount !== null && rawGenericAmount > 0) {
    // If backend returned amount in Rupees (e.g. 200 instead of 20000), convert to paise
    if (
      Math.abs(rawGenericAmount - fallbackAmountRupees) < 0.01 &&
      expectedPaise >= 1000
    ) {
      amountPaise = Math.round(rawGenericAmount * 100);
    } else {
      amountPaise = Math.round(rawGenericAmount);
    }
  }

  const razorpayKey = String(
    orderData.razorpay_key_id ||
      orderData.key_id ||
      orderData.key ||
      orderData.razorpayKeyId ||
      outerData.razorpay_key_id ||
      outerData.key_id ||
      outerData.key ||
      fallbackKey ||
      ''
  ).trim();

  if (!razorpayKey) {
    throw new Error('Missing Razorpay merchant key configuration.');
  }

  const rawLogo = orderData.logo_url || outerData.logo_url;
  const logoUrl =
    typeof rawLogo === 'string' && rawLogo.startsWith('https://') ? rawLogo : undefined;

  return {
    orderId: String(rawOrderId).trim(),
    amountPaise,
    currency: String(orderData.currency || outerData.currency || 'INR'),
    razorpayKey,
    logoUrl,
  };
};

export const buildSafeRazorpayPrefill = (user: any): Record<string, string> => {
  const prefill: Record<string, string> = {};
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  if (/\S+@\S+\.\S+/.test(email)) {
    prefill.email = email;
  }
  const phone = typeof user?.phone_number === 'string' ? user.phone_number.replace(/\s+/g, '') : '';
  if (phone.length >= 10) {
    prefill.contact = phone;
  }
  const name = typeof user?.full_name === 'string' ? user.full_name.trim() : '';
  if (name) {
    prefill.name = name;
  }
  return prefill;
};
