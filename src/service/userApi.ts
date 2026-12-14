import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithReauth } from './baseQueryWithReauth';

/* ================================================================
   userApi — Auth · Trips · S3 · Wallet PIN · Promos
   Base: /api  (set in baseQueryWithReauth)
   ================================================================ */

export const userApi = createApi({
  reducerPath: 'userApi',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Profile', 'Trips'],

  endpoints: (builder) => ({

    /* ─────────── AUTH (/auth) ─────────── */

    sendOtp: builder.mutation<any, { phone_number: string; role: string; device_id: string; allow_new_device?: boolean }>({
      query: (body) => ({
        url: '/auth/request-otp',
        method: 'POST',
        body,
      }),
    }),

    verifyOtp: builder.mutation<any, { phone_number: string; role: string; otp: string; device_id: string; allow_new_device?: boolean; referred_by?: string }>({
      query: (body) => ({
        url: '/auth/verify-otp',
        method: 'POST',
        body,
      }),
    }),

    getMe: builder.query<any, void>({
      query: () => '/auth/me',
      providesTags: ['Profile'],
    }),

    signOut: builder.mutation<any, { id: string; device_id: string; role: string }>({
      query: ({ id, device_id, role }) => ({
        url: `/auth/signout/${id}`,
        method: 'POST',
        body: { device_id, role },
      }),
      invalidatesTags: ['Profile'],
    }),

    /* ─────────── S3 (/s3) ─────────── */

    getPresignedUrl: builder.mutation<any, { key: string; contentType: string }>({
      query: (body) => ({
        url: '/s3/presigned-url',
        method: 'POST',
        body,
      }),
    }),

    /* ─────────── WALLET PIN (/drivers/wallet) ─────────── */

    setupWalletPin: builder.mutation<any, { id: string; pin: string }>({
      query: (body) => ({
        url: `/drivers/wallet/${body.id}/setup-pin`,
        method: 'POST',
        body: { pin: body.pin },
      }),
      invalidatesTags: ['Profile'],
    }),

    /* ─────────── PROMOS (/promos) ─────────── */

    validatePromo: builder.mutation<any, { code: string; amount: number }>({
      query: (body) => ({
        url: '/promos/validate',
        method: 'POST',
        body,
      }),
    }),

    getAvailablePromos: builder.query<any, void>({
      query: () => '/promos/available',
    }),

    /* ─────────── TRIPS (/trip) ─────────── */

    getTrips: builder.query<any, void>({
      query: () => '/trips',
      providesTags: ['Trips'],
    }),

    getTripById: builder.query<any, string>({
      query: (id) => `/trips/${id}`,
      providesTags: ['Trips'],
    }),

    createTrip: builder.mutation<any, any>({
      query: (body) => ({
        url: '/trips/create',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Trips'],
    }),

    updateTrip: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/trips/update/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Trips'],
    }),

    /* ─────────── PAYMENTS (/payment) ─────────── */

    createGenericOrder: builder.mutation<any, { amount: number }>({
      query: (body) => ({
        url: '/payment/generic-order',
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const {
  // Auth
  useSendOtpMutation,
  useVerifyOtpMutation,
  useGetMeQuery,
  useLazyGetMeQuery,
  useSignOutMutation,

  // S3
  useGetPresignedUrlMutation,

  // Wallet PIN
  useSetupWalletPinMutation,

  // Promos
  useValidatePromoMutation,
  useGetAvailablePromosQuery,
  useLazyGetAvailablePromosQuery,

  // Trips
  useGetTripsQuery,
  useLazyGetTripsQuery,
  useGetTripByIdQuery,
  useLazyGetTripByIdQuery,
  useCreateTripMutation,
  useUpdateTripMutation,

  // Payments
  useCreateGenericOrderMutation,
} = userApi;
