/** Placeholder for login-queue priority (plan P09) — wire Edge/socket admission later. */
export const PRIORITY_LOGIN_QUEUE_IMPLEMENTATION_NOTE =
  'Premium priority login: sort queued sockets by premium_entitlements.premium_expires_at > now(); add fairness anti-starvation.';
