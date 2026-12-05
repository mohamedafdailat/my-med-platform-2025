export const isPaidStatus = (status) => status === 'paid' || status === 'active';

export const subscriptionDeadline = (profile) =>
  profile?.subscription?.validUntil ?? profile?.subscription?.endDate ?? null;

export const deadlineMillis = (deadline) => typeof deadline?.toMillis === 'function'
  ? deadline.toMillis() : typeof deadline === 'string' ? Date.parse(deadline) : NaN;

export const hasPaidSubscription = (profile, now = Date.now()) => {
  if (!isPaidStatus(profile?.subscriptionStatus ?? profile?.subscription?.status)) return false;
  const deadline = subscriptionDeadline(profile);
  // Previously granted access without a recorded date remains valid until changed.
  if (deadline === null) return true;
  return typeof deadline?.toMillis === 'function' && deadline.toMillis() > now;
};
