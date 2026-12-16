import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithReauth } from './baseQueryWithReauth';

/* ================================================================
   driverApi — Drivers · Documents · Trip Verification
   Base: /api  (set in baseQueryWithReauth)
   ================================================================ */

export const driverApi = createApi({
  reducerPath: 'driverApi',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Driver', 'Documents', 'TripVerification', 'Referral', 'Support', 'DrivingTest', 'RideWallet'],

  endpoints: (builder) => ({

    /* ─────────── DRIVERS (/drivers) ─────────── */

    // PUBLIC — create new driver shell
    createDriver: builder.mutation<any, any>({
      query: (body) => ({
        url: '/drivers',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Driver'],
    }),

    // PUBLIC — admin verify driver
    adminVerifyDriver: builder.mutation<any, string>({
      query: (id) => ({
        url: `/drivers/admin-verify/${id}`,
        method: 'POST',
      }),
    }),

    // 🔒 PROTECTED — get my driver profile
    getDriverProfile: builder.query<any, void>({
      query: () => '/drivers/me',
      providesTags: ['Driver'],
    }),

    // 🔒 PROTECTED — delete my account
    deleteMyAccount: builder.mutation<any, void>({
      query: () => ({
        url: '/drivers/me',
        method: 'DELETE',
      }),
      invalidatesTags: ['Driver'],
    }),

    // 🔒 PROTECTED — reset my profile
    resetProfile: builder.mutation<any, void>({
      query: () => ({
        url: '/drivers/me/reset',
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    // 🔒 PROTECTED — get driver by ID
    getDriverById: builder.query<any, string>({
      query: (id) => `/drivers/${id}`,
      providesTags: ['Driver'],
    }),
    goOnline: builder.mutation<any, string>({
      query: (id) => ({
        url: `/drivers/${id}/go-online`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),
    goOffline: builder.mutation<any, string>({
      query: (id) => ({
        url: `/drivers/${id}/go-offline`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),
    // 🔒 PROTECTED — update driver
    updateDriver: builder.mutation<any, { id: string; data: any }>({
      query: ({ id, data }) => ({
        url: `/drivers/${id}`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: ['Driver'],
    }),
    updateDriverScore: builder.mutation<any, { id: string; score: number; timeframe: 'week' | 'month' }>({
      query: ({ id, score, timeframe }) => ({
        url: `/drivers/performance/${id}/percentile`,
        method: 'POST',
        body: { score, timeframe },
      }),
    }),

    /* ─────────── DRIVER DOCUMENTS (/drivers/documents) ─────────── */

    // Get all documents for a driver
    getDriverDocuments: builder.query<any, string>({
      query: (driverId) => `/drivers/documents/driver/${driverId}`,
      providesTags: ['Documents'],
    }),

    // Get S3 upload URL for document
    getDocUploadUrl: builder.mutation<any, { driverId: string; documentType: string; contentType: string }>({
      query: ({ driverId, ...body }) => ({
        url: `/drivers/documents/upload-url/${driverId}`,
        method: 'POST',
        body,
      }),
    }),

    // Save document after upload
    saveDocument: builder.mutation<any, {
      driverId: string;
      documentType: string;
      documentUrl: Record<string, string>;
      documentNumber?: string;
      document_number?: string;
      licenseNumber?: string;
      license_number?: string;
      panNumber?: string;
      pan_number?: string;
      aadhaarNumber?: string;
      aadhaar_number?: string;
      aadharNumber?: string;
      aadhar_number?: string;
      [key: string]: any;
    }>({
      query: ({ driverId, ...body }) => ({
        url: `/drivers/documents/save/${driverId}`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Documents', 'Driver'],
    }),

    // Submit all documents for review
    submitDocuments: builder.mutation<any, string>({
      query: (driverId) => ({
        url: `/drivers/documents/submit/${driverId}`,
        method: 'POST',
      }),
      invalidatesTags: ['Documents', 'Driver'],
    }),

    /* ─────────── VIDEO KYC (/kyc/video) ─────────── */

    // Request a Video KYC session
    requestVideoKyc: builder.mutation<any, { driverId: string; location?: { latitude: number; longitude: number } }>({
      query: ({ driverId, ...body }) => ({
        url: `/kyc/video/request/${driverId}`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Driver'],
    }),

    // Get Agora RTC token for a KYC session
    getVideoKycToken: builder.query<
      { channelName: string; token: string; uid: number; sessionId: string },
      { sessionId: string; driverId: string }
    >({
      query: ({ sessionId, driverId }) => ({
        url: `/kyc/video/token/${sessionId}?driverId=${driverId}`,
        method: 'GET',
      }),
    }),

    // Get current KYC session status
    getVideoKycStatus: builder.query<any, { driverId: string }>({
      query: ({ driverId }) => ({
        url: `/kyc/video/status/${driverId}`,
        method: 'GET',
      }),
      providesTags: ['Driver'],
    }),

    // Cancel a pending KYC request
    cancelVideoKyc: builder.mutation<any, { sessionId: string; driverId: string }>({
      query: ({ sessionId, driverId }) => ({
        url: `/kyc/video/cancel/${sessionId}`,
        method: 'POST',
        body: { driverId },
      }),
      invalidatesTags: ['Driver'],
    }),

    // Automatic 2-minute retry
    retryVideoKyc: builder.mutation<any, { sessionId: string; driverId: string }>({
      query: ({ sessionId, driverId }) => ({
        url: `/kyc/video/retry/${sessionId}`,
        method: 'POST',
        body: { driverId, attempt: 2 },
      }),
      invalidatesTags: ['Driver'],
    }),

    // Total 4-minute timeout -> move to admin scheduling
    timeoutVideoKycToSchedule: builder.mutation<any, { sessionId: string; driverId: string }>({
      query: ({ sessionId, driverId }) => ({
        url: `/kyc/video/timeout-to-schedule/${sessionId}`,
        method: 'POST',
        body: { driverId },
      }),
      invalidatesTags: ['Driver'],
    }),

    // Get confirmed scheduled appointment details
    getScheduledKycAppointment: builder.query<any, { driverId: string }>({
      query: ({ driverId }) => ({
        url: `/kyc/video/appointment/${driverId}`,
        method: 'GET',
      }),
      providesTags: ['Driver'],
    }),

    // Driver: Accept incoming Admin Video KYC call
    acceptIncomingVideoKyc: builder.mutation<any, { sessionId: string; driverId: string }>({
      query: ({ sessionId, driverId }) => ({
        url: `/kyc/video/driver-accept/${sessionId}`,
        method: 'POST',
        body: { driverId },
      }),
      invalidatesTags: ['Driver'],
    }),

    // Driver: Decline incoming Admin Video KYC call
    declineIncomingVideoKyc: builder.mutation<
      any,
      { sessionId: string; driverId: string; reason?: string }
    >({
      query: ({ sessionId, driverId, reason }) => ({
        url: `/kyc/video/driver-decline/${sessionId}`,
        method: 'POST',
        body: { driverId, reason },
      }),
    }),

    /* ─────────── GUIDED VIDEO DRIVING TEST (/driving-test) ─────────── */

    // Check Driving Test Eligibility (Must have Document KYC & Video KYC Approved)
    getDrivingTestEligibility: builder.query<any, { driverId: string }>({
      query: ({ driverId }) => ({
        url: `/driving-test/eligibility/${driverId}`,
        method: 'GET',
      }),
      providesTags: ['DrivingTest', 'Driver'],
    }),

    // Fetch Nearby Verified Empty Grounds for Driving Test
    getNearbyDrivingGrounds: builder.query<
      any,
      { lat: number; lng: number; radiusKm?: number }
    >({
      query: ({ lat, lng, radiusKm = 15 }) => ({
        url: `/driving-test/grounds/nearby?lat=${lat}&lng=${lng}&radiusKm=${radiusKm}`,
        method: 'GET',
      }),
      providesTags: ['DrivingTest'],
    }),

    // Fetch Assigned Driving Test Route with Checkpoints & Voice Instructions
    getDrivingTestRoute: builder.query<any, { driverId: string }>({
      query: ({ driverId }) => ({
        url: `/driving-test/routes/assigned/${driverId}`,
        method: 'GET',
      }),
      providesTags: ['DrivingTest'],
    }),

    // Start Driving Test Session
    startDrivingTestSession: builder.mutation<any, {
      driverId: string;
      routeId?: string;
      testMode?: 'EMPTY_GROUND' | 'ROAD_ROUTE';
      deviceModel: string;
      simultaneousCameraSupported: boolean;
      groundInfo?: {
        source: 'VERIFIED' | 'PLACES' | 'CUSTOM_PINNED';
        groundId?: string;
        name: string;
        centerLat: number;
        centerLng: number;
        radiusMeters: number;
        headingDeg: number;
        footprintWidthM: number;
        footprintLengthM: number;
        conesUsed: boolean;
      };
      mountCalibration?: {
        pitchDeg: number;
        rollDeg: number;
        calibratedAt: number;
      };
      checkpoints?: any[];
    }>({
      query: (body) => ({
        url: '/driving-test/start',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DrivingTest', 'Driver'],
    }),

    // Request Pre-signed S3 Upload URL from Backend
    getDrivingRecordingUploadUrl: builder.mutation<any, {
      sessionId: string;
      cameraType: 'FRONT' | 'REAR' | 'COMPOSITE';
      segmentIndex: number;
      contentType?: string;
    }>({
      query: (body) => ({
        url: '/driving-test/recordings/upload-url',
        method: 'POST',
        body,
      }),
    }),

    // Upload Segmented Video Chunk Metadata / URL
    uploadDrivingRecordingSegment: builder.mutation<any, {
      sessionId: string;
      cameraType: 'FRONT' | 'REAR' | 'COMPOSITE';
      segmentIndex: number;
      durationMs: number;
      s3Key?: string;
      fileSizeBytes?: number;
      checksum?: string;
    }>({
      query: (body) => ({
        url: '/driving-test/recordings/segment',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DrivingTest'],
    }),

    // Stream GPS & Telemetry Batch
    sendDrivingTelemetryBatch: builder.mutation<any, {
      sessionId: string;
      telemetryPoints: any[];
    }>({
      query: (body) => ({
        url: '/driving-test/telemetry',
        method: 'POST',
        body,
      }),
    }),

    // Log Reached Checkpoint
    recordCheckpointArrival: builder.mutation<any, {
      sessionId: string;
      checkpointId: string;
      reachedAt: number;
      speedKmh: number;
    }>({
      query: (body) => ({
        url: '/driving-test/checkpoint',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DrivingTest'],
    }),

    // Complete Driving Test and Trigger Score Engine
    completeDrivingTestSession: builder.mutation<any, {
      sessionId: string;
      driverId: string;
      totalDurationSeconds: number;
      totalDistanceMeters: number;
      checkpointsCompleted: any;
      eventsSummary: any;
      testMode?: 'EMPTY_GROUND' | 'ROAD_ROUTE';
      conesUsed?: boolean;
      groundMetadata?: any;
    }>({
      query: (body) => ({
        url: '/driving-test/complete',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DrivingTest', 'Driver'],
    }),

    // Get Driving Test Score, Breakdown and Decision
    getDrivingTestResult: builder.query<any, { sessionId: string }>({
      query: ({ sessionId }) => ({
        url: `/driving-test/result/${sessionId}`,
        method: 'GET',
      }),
      providesTags: ['DrivingTest'],
    }),

    // Get Full Onboarding Final Status
    getOnboardingFinalStatus: builder.query<any, { driverId: string }>({
      query: ({ driverId }) => ({
        url: `/drivers/onboarding-status/${driverId}`,
        method: 'GET',
      }),
      providesTags: ['DrivingTest', 'Driver'],
    }),

    /* ─────────── TRIP VERIFICATION (/drivers/trip-verification) ─────────── */

    // Submit trip photos (selfie + multiple car images)
    submitTripPhotos: builder.mutation<any, {
      driverId: string;
      selfie_url: string;
      car_images: string[];
      car_image_url?: string;
      trip_id?: string;
    }>({
      query: ({ driverId, ...body }) => ({
        url: `/drivers/trip-verification/submit/${driverId}`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['TripVerification', 'Driver'],
    }),

    /* ─────────── TRIP LIFECYCLE (/trip) ─────────── */

    getIncomingTrips: builder.query<any, string | undefined>({
      query: (bookingType) => (bookingType ? `/trips/all?booking_type=${bookingType}` : '/trips/all'),
      providesTags: ['Driver'],
    }),

    getActiveTrip: builder.query<any, string>({
      query: (driverId) => `/trips/active?driver_id=${driverId}`,
      providesTags: ['Driver'],
    }),

    acceptTrip: builder.mutation<any, { tripId: string; driverId: string }>({
      query: ({ tripId, driverId }) => ({
        url: `/trips/${tripId}/accept`,
        method: 'POST',
        body: { driver_id: driverId },
      }),
      invalidatesTags: ['Driver'],
    }),

    startTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/start`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    arrivedTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/arrived`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    arrivingTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/arriving`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    destinationReachedTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/destination-reached`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    waitingTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/waiting`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    startReturnTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/return-start`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    toggleDayHalt: builder.mutation<any, { tripId: string; is_day_halt: boolean }>({
      query: ({ tripId, is_day_halt }) => ({
        url: `/trips/${tripId}/toggle-day-halt`,
        method: 'POST',
        body: { is_day_halt },
      }),
      invalidatesTags: ['Driver'],
    }),

    returnReachedTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/return-reached`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    cancelTrip: builder.mutation<any, { tripId: string; cancel_reason: string; cancel_by: string; notes?: string }>({
      query: ({ tripId, ...body }) => ({
        url: `/trips/cancel/${tripId}`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Driver'],
    }),

    completeTrip: builder.mutation<any, { tripId: string; distance_km?: number; trip_duration_minutes?: number; user_rating?: number; payment_mode?: string }>({
      query: ({ tripId, ...body }) => ({
        url: `/trips/${tripId}/complete`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Driver', 'RideWallet'],
    }),

    skipTrip: builder.mutation<any, string>({
      query: (tripId) => ({
        url: `/trips/${tripId}/skip`,
        method: 'POST',
      }),
      invalidatesTags: ['Driver'],
    }),

    // Get latest trip verification status
    getTripVerificationStatus: builder.query<any, string>({
      query: (driverId) => `/drivers/trip-verification/status/${driverId}`,
      providesTags: ['TripVerification'],
    }),

    /* ─────────── PERFORMANCE (/drivers/performance) ─────────── */

    getDriverPerformance: builder.query<any, { driverId: string; period?: string }>({
      query: ({ driverId, period }) => {
        let url = `/drivers/performance/${driverId}`;
        if (period) { url += `?period=${period}`; }
        return url;
      },
      providesTags: ['Driver'],
    }),

    /* ─────────── EARNINGS (/drivers/earnings) ─────────── */

    getEarningsSummary: builder.query<any, { driverId: string; from?: string; to?: string }>({
      query: ({ driverId, from, to }) => {
        let url = `/drivers/earnings/${driverId}/summary`;
        const params: string[] = [];
        if (from) { params.push(`from=${from}`); }
        if (to) { params.push(`to=${to}`); }
        if (params.length) { url += `?${params.join('&')}`; }
        return url;
      },
      providesTags: ['Driver'],
    }),

    // Get earnings transactions
    getEarningsTransactions: builder.query<any, { driverId: string; limit?: number; offset?: number; from?: string; to?: string }>({
      query: ({ driverId, limit = 20, offset = 0, from, to }) => {
        let url = `/drivers/earnings/${driverId}/transactions?limit=${limit}&offset=${offset}`;
        if (from) { url += `&from=${from}`; }
        if (to) { url += `&to=${to}`; }
        return url;
      },
      providesTags: ['Driver'],
    }),

    /* ─────────── EXISTING WALLET (/drivers/wallet) — UNCHANGED ─────────── */

    // Get wallet balance
    getWalletBalance: builder.query<any, string>({
      query: (driverId) => `/drivers/wallet/${driverId}/balance`,
      providesTags: ['Driver'],
    }),

    // Get wallet transactions
    getWalletTransactions: builder.query<any, { driverId: string; limit?: number; offset?: number }>({
      query: ({ driverId, limit = 20, offset = 0 }) => `/drivers/wallet/${driverId}/transactions?limit=${limit}&offset=${offset}`,
      providesTags: ['Driver'],
    }),

    // Create topup order
    createWalletTopupOrder: builder.mutation<any, { driverId: string; amount: number }>({
      query: ({ driverId, amount }) => ({
        url: `/drivers/wallet/${driverId}/topup/order`,
        method: 'POST',
        body: { amount },
      }),
    }),

    // Verify topup payment
    verifyWalletTopupPayment: builder.mutation<any, { driverId: string; amount: number; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; }>({
      query: ({ driverId, amount, razorpay_order_id, razorpay_payment_id, razorpay_signature }) => ({
        url: `/drivers/wallet/${driverId}/topup/verify`,
        method: 'POST',
        body: { amount, razorpay_order_id, razorpay_payment_id, razorpay_signature },
      }),
      invalidatesTags: ['Driver'],
    }),

    /* ─────────── SEPARATE RIDE-VALUE WALLET & RECHARGE PLANS ─────────── */

    // Fetch backend-configured 1:10 recharge plans
    getRechargePlans: builder.query<any, void>({
      query: () => '/recharge-plans',
      providesTags: ['RideWallet'],
    }),

    // Create one-time Razorpay order for selected recharge plan (with optional bonus promo_code)
    createRechargeOrder: builder.mutation<any, { plan_id: number | string; idempotency_key: string; promo_code?: string }>({
      query: (body) => ({
        url: '/wallet/recharge/create-order',
        method: 'POST',
        body,
      }),
    }),

    // List available promo / referral bonus codes for the driver
    getAvailablePromos: builder.query<any, void>({
      query: () => '/promos/available',
      providesTags: ['RideWallet', 'Referral'],
    }),

    // Validate a promo code against a recharge ride-value amount
    validatePromoCode: builder.mutation<any, { code: string; amount: number }>({
      query: (body) => ({
        url: '/promos/validate',
        method: 'POST',
        body,
      }),
    }),

    // Verify Razorpay payment signature & credit 10x ride value server-side
    verifyRechargePayment: builder.mutation<any, { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }>({
      query: (body) => ({
        url: '/wallet/recharge/verify',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['RideWallet', 'Driver'],
    }),

    // Check recharge payment/credit status for network recovery
    getRechargeStatus: builder.query<any, string>({
      query: (orderId) => `/wallet/recharge/status/${orderId}`,
      providesTags: ['RideWallet'],
    }),

    // Get available ride-value wallet balance
    getRideWalletBalance: builder.query<any, string | void>({
      query: () => '/wallet/balance',
      providesTags: ['RideWallet', 'Driver'],
    }),

    // Get full ride-value wallet summary (available, total credited, total deducted)
    getRideWalletSummary: builder.query<any, string | void>({
      query: () => '/wallet/summary',
      providesTags: ['RideWallet', 'Driver'],
    }),

    // Get paginated ride-value wallet transactions (recharges, ride deductions, adjustments)
    getRideWalletTransactions: builder.query<any, { limit?: number; offset?: number; type?: string; source?: string } | void>({
      query: (args) => {
        const { limit = 20, offset = 0, type, source } = args || {};
        const params = [`limit=${limit}`, `offset=${offset}`];
        if (type) params.push(`type=${encodeURIComponent(type)}`);
        if (source) params.push(`source=${encodeURIComponent(source)}`);
        return `/wallet/transactions?${params.join('&')}`;
      },
      providesTags: ['RideWallet', 'Driver'],
    }),

    /* ─────────── RIDE ACTIVITY (/drivers/activity) ─────────── */

    // Get ride activity history
    /* ─────────── FCM TOKEN (/drivers/:id/fcm-token) ─────────── */

    saveFcmToken: builder.mutation<any, { driverId: string; fcmToken: string }>({
      query: ({ driverId, fcmToken }) => ({
        url: `/drivers/${driverId}/fcm-token`,
        method: 'PATCH',
        body: { fcm_token: fcmToken },
      }),
    }),

    getRideActivity: builder.query<any, { driverId: string; limit?: number; offset?: number; from?: string; to?: string; status?: string }>({
      query: ({ driverId, limit, offset, from, to, status }) => {
        let url = `/drivers/activity/${driverId}`;
        const params: string[] = [];
        if (limit) { params.push(`limit=${limit}`); }
        if (offset) { params.push(`offset=${offset}`); }
        if (from) { params.push(`from=${from}`); }
        if (to) { params.push(`to=${to}`); }
        if (status) { params.push(`status=${status}`); }
        if (params.length) { url += `?${params.join('&')}`; }
        return url;
      },
      providesTags: ['Driver'],
    }),
    getTripById: builder.query<any, string>({
      query: (tripId) => `/trips/bytripid/${tripId}`,
      providesTags: ['Driver'],
    }),
    getTodayOverview: builder.query<any, string>({
      query: (driverId) => `/drivers/today-overview/${driverId}`,
      providesTags: ['Driver'],
    }),

    /* ─────────── SOS (/sos) ─────────── */
    triggerSos: builder.mutation<any, { trip_id?: string }>({
      query: (body) => ({
        url: `/sos/trigger`,
        method: 'POST',
        body,
      }),
    }),

    /* ─────────── REFERRAL (/drivers/referral) ─────────── */

    getMyReferralCode: builder.query<any, void>({
      query: () => '/drivers/referral/code',
      providesTags: ['Referral'],
    }),

    getMyReferralStats: builder.query<any, void>({
      query: () => '/drivers/referral/stats',
      providesTags: ['Referral'],
    }),

    applyReferralCode: builder.mutation<any, { code: string }>({
      query: (body) => ({
        url: '/drivers/referral/apply',
        method: 'POST',
        body,
      }),
    }),

    /* ─────────── SUPPORT (/support) ─────────── */

    // Get active FAQs for Help Center
    getSupportFaqs: builder.query<any, void>({
      query: () => '/support/faqs',
      providesTags: ['Support'],
    }),

    // Create a support ticket
    createSupportTicket: builder.mutation<any, { driver_id: string; subject: string; description: string; priority?: string; category?: string }>({
      query: (body) => ({
        url: '/support/tickets',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Support'],
    }),

    // Get driver's own tickets
    getMyTickets: builder.query<any, string>({
      query: (driverId) => `/support/tickets/driver/${driverId}`,
      providesTags: ['Support'],
    }),

    // Get messages for a specific ticket
    getTicketMessages: builder.query<any, string>({
      query: (ticketId) => `/support/tickets/${ticketId}/messages`,
      providesTags: ['Support'],
    }),
  }),
});

export const {
  // Drivers
  useCreateDriverMutation,
  useAdminVerifyDriverMutation,
  useGetDriverProfileQuery,
  useLazyGetDriverProfileQuery,
  useDeleteMyAccountMutation,
  useResetProfileMutation,
  useGetDriverByIdQuery,
  useLazyGetDriverByIdQuery,
  useUpdateDriverMutation,
  useUpdateDriverScoreMutation,

  // Documents
  useGetDriverDocumentsQuery,
  useLazyGetDriverDocumentsQuery,
  useGetDocUploadUrlMutation,
  useSaveDocumentMutation,
  useSubmitDocumentsMutation,

  // Trip Verification
  useSubmitTripPhotosMutation,
  useGetTripVerificationStatusQuery,
  useLazyGetTripVerificationStatusQuery,

  // Performance
  useGetDriverPerformanceQuery,
  useLazyGetDriverPerformanceQuery,

  // Earnings
  useGetEarningsSummaryQuery,
  useLazyGetEarningsSummaryQuery,
  useGetEarningsTransactionsQuery,
  useLazyGetEarningsTransactionsQuery,

  // Existing Wallet
  useGetWalletBalanceQuery,
  useLazyGetWalletBalanceQuery,
  useGetWalletTransactionsQuery,
  useLazyGetWalletTransactionsQuery,
  useCreateWalletTopupOrderMutation,
  useVerifyWalletTopupPaymentMutation,

  // Separate Ride-Value Wallet & Recharge Plans
  useGetRechargePlansQuery,
  useLazyGetRechargePlansQuery,
  useCreateRechargeOrderMutation,
  useVerifyRechargePaymentMutation,
  useGetRechargeStatusQuery,
  useLazyGetRechargeStatusQuery,
  useGetRideWalletBalanceQuery,
  useLazyGetRideWalletBalanceQuery,
  useGetRideWalletSummaryQuery,
  useLazyGetRideWalletSummaryQuery,
  useGetRideWalletTransactionsQuery,
  useLazyGetRideWalletTransactionsQuery,

  // FCM Token
  useSaveFcmTokenMutation,

  // Ride Activity
  useGetRideActivityQuery,
  useLazyGetRideActivityQuery,

  // Trip Details
  useGetTripByIdQuery,
  useLazyGetTripByIdQuery,

  // Online Status
  useGoOnlineMutation,
  useGoOfflineMutation,

  // Trip Lifecycle
  useGetIncomingTripsQuery,
  useLazyGetIncomingTripsQuery,
  useGetActiveTripQuery,
  useLazyGetActiveTripQuery,
  useAcceptTripMutation,
  useStartTripMutation,
  useArrivingTripMutation,
  useArrivedTripMutation,
  useDestinationReachedTripMutation,
  useWaitingTripMutation,
  useStartReturnTripMutation,
  useToggleDayHaltMutation,
  useReturnReachedTripMutation,
  useCancelTripMutation,
  useSkipTripMutation,
  useCompleteTripMutation,

  // Today Overview
  useGetTodayOverviewQuery,
  useLazyGetTodayOverviewQuery,

  // SOS
  useTriggerSosMutation,

  // Referral & Promo Bonus
  useGetMyReferralCodeQuery,
  useLazyGetMyReferralCodeQuery,
  useGetMyReferralStatsQuery,
  useLazyGetMyReferralStatsQuery,
  useApplyReferralCodeMutation,
  useGetAvailablePromosQuery,
  useValidatePromoCodeMutation,

  // Support
  useGetSupportFaqsQuery,
  useLazyGetSupportFaqsQuery,
  useCreateSupportTicketMutation,
  useGetMyTicketsQuery,
  useLazyGetMyTicketsQuery,
  useGetTicketMessagesQuery,
  useLazyGetTicketMessagesQuery,

  // Video KYC
  useRequestVideoKycMutation,
  useGetVideoKycTokenQuery,
  useLazyGetVideoKycTokenQuery,
  useGetVideoKycStatusQuery,
  useLazyGetVideoKycStatusQuery,
  useCancelVideoKycMutation,
  useRetryVideoKycMutation,
  useTimeoutVideoKycToScheduleMutation,
  useGetScheduledKycAppointmentQuery,
  useLazyGetScheduledKycAppointmentQuery,
  useAcceptIncomingVideoKycMutation,
  useDeclineIncomingVideoKycMutation,

  // Guided Video Driving Test
  useGetDrivingTestEligibilityQuery,
  useLazyGetDrivingTestEligibilityQuery,
  useGetNearbyDrivingGroundsQuery,
  useLazyGetNearbyDrivingGroundsQuery,
  useGetDrivingTestRouteQuery,
  useLazyGetDrivingTestRouteQuery,
  useStartDrivingTestSessionMutation,
  useGetDrivingRecordingUploadUrlMutation,
  useUploadDrivingRecordingSegmentMutation,
  useSendDrivingTelemetryBatchMutation,
  useRecordCheckpointArrivalMutation,
  useCompleteDrivingTestSessionMutation,
  useGetDrivingTestResultQuery,
  useLazyGetDrivingTestResultQuery,
  useGetOnboardingFinalStatusQuery,
  useLazyGetOnboardingFinalStatusQuery,
} = driverApi;

