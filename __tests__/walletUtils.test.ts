import {
  normalizeRechargePlans,
  normalizeWalletSummary,
  normalizeWalletTransactions,
  extractRazorpayErrorMessage,
  extractRechargeOrderConfig,
  buildSafeRazorpayPrefill,
  formatINR,
  generateIdempotencyKey,
} from '../src/utils/walletUtils';

describe('walletUtils', () => {
  describe('normalizeRechargePlans', () => {
    it('normalizes active plans sorted by display_order and preserves 10x values', () => {
      const raw = {
        data: {
          plans: [
            { id: 2, plan_name: 'Standard', recharge_amount: 100, ride_value: 1000, conversion_multiplier: 10, is_active: true, display_order: 2 },
            { id: 1, plan_name: 'Starter', recharge_amount: 50, ride_value: 500, conversion_multiplier: 10, is_active: true, display_order: 1 },
            { id: 3, plan_name: 'Inactive', recharge_amount: 200, ride_value: 2000, is_active: false, display_order: 3 },
          ],
        },
      };

      const plans = normalizeRechargePlans(raw);
      expect(plans).toHaveLength(2);
      expect(plans[0].recharge_amount).toBe(50);
      expect(plans[0].ride_value).toBe(500);
      expect(plans[1].recharge_amount).toBe(100);
      expect(plans[1].ride_value).toBe(1000);
    });

    it('derives ride_value from conversion_multiplier when omitted', () => {
      const plans = normalizeRechargePlans([{ id: 1, recharge_amount: 500, conversion_multiplier: 10 }]);
      expect(plans).toHaveLength(1);
      expect(plans[0].ride_value).toBe(5000);
    });
  });

  describe('normalizeWalletSummary', () => {
    it('supports both new summary fields and legacy balance field without negative balances', () => {
      const summary = normalizeWalletSummary({
        data: {
          available_balance: 950,
          total_credited: 1000,
          total_deducted: 50,
          low_balance_threshold: 100,
          min_required_balance: 1,
        },
      });
      expect(summary.available_balance).toBe(950);
      expect(summary.total_credited).toBe(1000);
      expect(summary.total_deducted).toBe(50);

      const legacy = normalizeWalletSummary({ data: { balance: -20 } });
      expect(legacy.available_balance).toBe(0);
    });
  });

  describe('normalizeWalletTransactions', () => {
    it('normalizes RECHARGE credits and COMPLETED_RIDE debits with ledger references', () => {
      const txs = normalizeWalletTransactions({
        data: [
          {
            id: 101,
            transaction_reference: 'TXN_RCH_100',
            transaction_type: 'CREDIT',
            source: 'RECHARGE',
            amount: 1000,
            actual_payment_amount: 100,
            balance_before: 0,
            balance_after: 1000,
            payment_reference: 'pay_abc123',
            status: 'SUCCESS',
            created_at: '2026-12-01T10:00:00Z',
          },
          {
            id: 102,
            transaction_reference: 'TXN_RIDE_50',
            transaction_type: 'DEBIT',
            source: 'COMPLETED_RIDE',
            amount: 50,
            balance_before: 1000,
            balance_after: 950,
            ride_id: 'TRP-99',
            status: 'SUCCESS',
            created_at: '2026-12-01T11:00:00Z',
          },
        ],
      });

      expect(txs).toHaveLength(2);
      expect(txs[0].signed_amount).toBe(1000);
      expect(txs[0].actual_payment_amount).toBe(100);
      expect(txs[0].balance_after).toBe(1000);
      expect(txs[1].signed_amount).toBe(-50);
      expect(txs[1].ride_id).toBe('TRP-99');
      expect(txs[1].balance_before).toBe(1000);
      expect(txs[1].balance_after).toBe(950);
    });
  });

  describe('helpers', () => {
    it('formats INR amounts and extracts Razorpay error descriptions', () => {
      expect(formatINR(1000)).toBe('₹1,000.00');
      expect(formatINR(50, 0)).toBe('₹50');
      expect(generateIdempotencyKey('rch')).toMatch(/^rch_\d+_[a-z0-9]+$/);
      expect(
        extractRazorpayErrorMessage(JSON.stringify({ error: { description: 'Payment cancelled by user' } }))
      ).toBe('Payment cancelled by user');
      expect(
        extractRazorpayErrorMessage({ status: 'FETCH_ERROR', error: 'Network request failed' })
      ).toBe('Network request failed');
    });

    it('extracts Razorpay order config safely across rupees vs paise and integer id vs razorpay_order_id', () => {
      const cfg = extractRechargeOrderConfig(
        {
          data: {
            id: 42,
            razorpay_order_id: 'order_Test123456',
            amount: 200,
            key_id: 'rzp_test_server_key',
          },
        },
        200,
        'rzp_test_fallback'
      );
      expect(cfg.orderId).toBe('order_Test123456');
      expect(cfg.amountPaise).toBe(20000);
      expect(cfg.razorpayKey).toBe('rzp_test_server_key');

      const paiseCfg = extractRechargeOrderConfig(
        {
          order_id: 'order_Paise999',
          amount_paise: 10000,
        },
        100,
        'rzp_test_fallback'
      );
      expect(paiseCfg.orderId).toBe('order_Paise999');
      expect(paiseCfg.amountPaise).toBe(10000);
      expect(paiseCfg.razorpayKey).toBe('rzp_test_fallback');

      expect(() =>
        extractRechargeOrderConfig({ data: { id: 15 } }, 200, 'rzp_test_fallback')
      ).toThrow('internal order ID');

      expect(
        buildSafeRazorpayPrefill({ email: 'bad-email', phone_number: '98765 43210', full_name: 'Karthik' })
      ).toEqual({ contact: '9876543210', name: 'Karthik' });
    });
  });
});
