import { z } from "zod";
import { JOBS_PAGE_SIZE } from "@/features/jobs/constants/jobs";
import {
  createJobBodySchema,
  jobSchema,
  jobsPageSchema,
  publicJobSchema,
} from "@/features/jobs/schemas/jobs";
import type { CreateJobBody, Job, JobsPage, PublicJob } from "@/features/jobs/types/jobs";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const JOBS_TAG = "Jobs";
const PUBLIC_JOB_TAG = "PublicJob";

const jobsUrl = (profileId: string) => profilePath(profileId, "jobs");
const jobUrl = (profileId: string, jobId: string) =>
  `${jobsUrl(profileId)}/${encodeURIComponent(jobId)}`;

export const jobsApi = apiSlice
  .enhanceEndpoints({ addTagTypes: [JOBS_TAG, PUBLIC_JOB_TAG] })
  .injectEndpoints({
    endpoints: (build) => ({
      listJobs: build.infiniteQuery<JobsPage, { profileId: string; q?: string }, string | null>({
        infiniteQueryOptions: {
          initialPageParam: null,
          getNextPageParam: (last) => last.nextCursor,
        },
        query: ({ queryArg: { profileId, q }, pageParam }) => ({
          url: jobsUrl(profileId),
          params: {
            limit: JOBS_PAGE_SIZE,
            ...(q ? { q } : {}),
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        }),
        responseSchema: jobsPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: JOBS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      getJob: build.query<Job, { profileId: string; jobId: string }>({
        query: ({ profileId, jobId }) => jobUrl(profileId, jobId),
        responseSchema: jobSchema,
        providesTags: (_result, _error, { profileId, jobId }) => [
          { type: JOBS_TAG, id: jobId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      createJob: build.mutation<
        Job,
        { profileId: string; idempotencyKey: string; body: CreateJobBody }
      >({
        query: ({ profileId, idempotencyKey, body }) => ({
          url: jobsUrl(profileId),
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body,
        }),
        argSchema: z.object({
          profileId: z.guid(),
          idempotencyKey: z.string().min(1),
          body: createJobBodySchema,
        }),
        responseSchema: jobSchema,
        invalidatesTags: (_result, _error, { profileId }) => [{ type: JOBS_TAG, id: profileId }],
      }),
      getPublicJob: build.query<PublicJob, string>({
        query: (token) => `/v1/jobs/${encodeURIComponent(token)}`,
        responseSchema: publicJobSchema,
        providesTags: (_result, _error, token) => [{ type: PUBLIC_JOB_TAG, id: token }],
      }),
      acceptJob: build.mutation<void, { token: string; name: string; email: string }>({
        query: ({ token, name, email }) => ({
          url: `/v1/jobs/${encodeURIComponent(token)}/accept`,
          method: "POST",
          body: { name, email },
        }),
        invalidatesTags: (_result, _error, { token }) => [{ type: PUBLIC_JOB_TAG, id: token }],
      }),
      markPaymentDone: build.mutation<
        Job,
        { profileId: string; jobId: string; position: number; deliveryLink: string }
      >({
        query: ({ profileId, jobId, position, deliveryLink }) => ({
          url: `${jobUrl(profileId, jobId)}/payments/${position}/done`,
          method: "POST",
          body: { deliveryLink },
        }),
        responseSchema: jobSchema,
        async onQueryStarted({ profileId, jobId }, { dispatch, queryFulfilled }) {
          try {
            const { data } = await queryFulfilled;
            dispatch(jobsApi.util.upsertQueryData("getJob", { profileId, jobId }, data));
          } catch {
            // Shown by the dialog.
          }
        },
        invalidatesTags: (_result, error, { profileId, jobId }) =>
          error
            ? [
                { type: JOBS_TAG, id: profileId },
                { type: JOBS_TAG, id: jobId },
              ]
            : [{ type: JOBS_TAG, id: profileId }],
      }),
      proposeChange: build.mutation<
        Job,
        {
          profileId: string;
          jobId: string;
          idempotencyKey: string;
          body: { title: string; amountUsd: string; dueDays: number };
        }
      >({
        query: ({ profileId, jobId, idempotencyKey, body }) => ({
          url: `${jobUrl(profileId, jobId)}/payments`,
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body,
        }),
        responseSchema: jobSchema,
        async onQueryStarted({ profileId, jobId }, { dispatch, queryFulfilled }) {
          try {
            const { data } = await queryFulfilled;
            dispatch(jobsApi.util.upsertQueryData("getJob", { profileId, jobId }, data));
          } catch {
            // Shown by the dialog.
          }
        },
        invalidatesTags: (_result, error, { profileId, jobId }) =>
          error
            ? [
                { type: JOBS_TAG, id: profileId },
                { type: JOBS_TAG, id: jobId },
              ]
            : [{ type: JOBS_TAG, id: profileId }],
      }),
      withdrawChange: build.mutation<void, { profileId: string; jobId: string; position: number }>({
        query: ({ profileId, jobId, position }) => ({
          url: `${jobUrl(profileId, jobId)}/payments/${position}`,
          method: "DELETE",
        }),
        invalidatesTags: (_result, _error, { profileId, jobId }) => [
          { type: JOBS_TAG, id: profileId },
          { type: JOBS_TAG, id: jobId },
        ],
      }),
      acceptChange: build.mutation<
        void,
        { token: string; position: number; proposedAt: string; name: string; email: string }
      >({
        query: ({ token, position, proposedAt, name, email }) => ({
          url: `/v1/jobs/${encodeURIComponent(token)}/payments/${position}/accept`,
          method: "POST",
          body: { name, email, proposedAt },
        }),
        invalidatesTags: (_result, _error, { token }) => [{ type: PUBLIC_JOB_TAG, id: token }],
      }),
      deleteJob: build.mutation<void, { profileId: string; jobId: string }>({
        query: ({ profileId, jobId }) => ({ url: jobUrl(profileId, jobId), method: "DELETE" }),
        invalidatesTags: (_result, _error, { profileId, jobId }) => [
          { type: JOBS_TAG, id: profileId },
          { type: JOBS_TAG, id: jobId },
        ],
      }),
    }),
  });

export const {
  useListJobsInfiniteQuery,
  useGetJobQuery,
  useCreateJobMutation,
  useDeleteJobMutation,
  useMarkPaymentDoneMutation,
  useProposeChangeMutation,
  useWithdrawChangeMutation,
  useGetPublicJobQuery,
  useAcceptJobMutation,
  useAcceptChangeMutation,
} = jobsApi;
