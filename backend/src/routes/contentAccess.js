import { hasPaidSubscription, subscriptionDeadline } from './subscriptionAccess.js';

export const isSemester = (value) => typeof value === 'string' && /^(?:[1-9]|1[0-2])$/.test(value);
export const isContentSemester = (value) => value === 'all' || isSemester(value);
export const hasAdminAccess = (claims) => claims?.role === 'admin' && claims.adminAccessVersion === 1;

// Read trusted Auth claims and the current profile on every request. A student's
// selected level is never taken from request bodies or stale token claims.
export const getContentAccess = async ({ auth, db, uid }) => {
  const [account, profile] = await Promise.all([
    auth.getUser(uid),
    db.collection('users').doc(uid).get(),
  ]);
  if (account.disabled) {
    const error = new Error('Account disabled');
    error.status = 403;
    throw error;
  }
  const data = profile.data();
  const semester = data?.semester;
  return {
    uid,
    administrator: hasAdminAccess(account.customClaims),
    unlimitedAccess: account.customClaims?.unlimitedAccess === true,
    paid: hasPaidSubscription(data),
    deadline: subscriptionDeadline(data),
    semester: isSemester(semester) ? semester : null,
  };
};

export const hasCatalogueAccess = (access) => access.administrator || access.unlimitedAccess || access.paid;

export const canReadSemester = (data, access) => access.administrator || access.unlimitedAccess || (
  access.paid && isContentSemester(data.semester) && (
    data.semester === 'all' || data.semester === access.semester
  )
);

export const canReadCourse = (data, access) => access.administrator || (
  (data.editorialStatus === undefined || data.editorialStatus === 'published') &&
  data.status !== 'inactive' && canReadSemester(data, access)
);

export const canReadPersonalContent = (data, ownerField, access) => access.administrator || (
  data.visibility === 'private' && data[ownerField] === access.uid
) || (data.visibility === 'shared' && canReadSemester(data, access));
