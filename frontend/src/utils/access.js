import { toDate } from './dates';

// Match the server and Firebase rules: legacy admin claims grant no admin access.
export const hasAdminAccess = (claims) => claims?.role === 'admin' && claims.adminAccessVersion === 1;

export const getSubscriptionDeadline = (user) =>
  user?.subscription?.validUntil ?? user?.subscription?.endDate ?? null;

export const hasPaidSubscription = (user, now = Date.now()) => {
  const status = user?.subscriptionStatus ?? user?.subscription?.status;
  if (status !== 'paid' && status !== 'active') return false;
  const deadline = getSubscriptionDeadline(user);
  if (deadline === null) return true;
  if (typeof deadline !== 'object') return false;
  const date = toDate(deadline);
  return date !== null && date.getTime() > now;
};
