import { z } from 'zod';

export * from './primitives.ts';
export * from './rows.ts';
export * from './categories.ts';
export * from './onboarding.ts';
export * from './ops.ts';

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export const ErrorCode = z.enum([
  'bad_request',
  'unauthenticated',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'invalid_credentials',
  'not_configured',
  'internal',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ApiErrorBody = z.object({
  error: z.object({ code: ErrorCode, message: z.string() }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;

/* ------------------------------------------------------------------ */
/* Health & auth                                                       */
/* ------------------------------------------------------------------ */

export const HealthResponse = z.object({
  ok: z.boolean(),
  time: z.string(),
  db: z.object({
    ok: z.boolean(),
    latency_ms: z.number(),
    migrations: z.array(z.string()),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/**
 * Sign-in (D-022): one fixed username + password (Wrangler secrets), entered once per device.
 * Success issues a long-lived device token in an HttpOnly cookie, renewed on use.
 */
export const LoginRequest = z.object({
  username: z.string().min(1).max(200),
  password: z.string().min(1).max(500),
  device_label: z.string().trim().min(1).max(60).optional(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const AuthStatus = z.object({ authenticated: z.boolean() });
export type AuthStatus = z.infer<typeof AuthStatus>;
export * from './planner.ts';
