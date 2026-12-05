import express from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import { hasAdminAccess, isSemester } from './contentAccess.js';
import { deadlineMillis, isPaidStatus, subscriptionDeadline } from './subscriptionAccess.js';

const roles = new Set(['student', 'teacher', 'admin', 'user']);
const statuses = new Set(['unpaid', 'paid', 'free', 'active', 'inactive']);
const plans = new Set(['free', 'student', 'monthly', 'annual', 'student_plus', 'premium', 'annual_student']);

const isValidDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const subscriptionError = () => Object.assign(
  new Error('Choisissez une formule payante et un dernier jour d’accès à venir.'), { status: 400 }
);

export const createRequireAdmin = (auth) => async (req, res, next) => {
  try {
    const account = await auth.getUser(req.user.uid);
    if (account.disabled || !hasAdminAccess(account.customClaims)) {
      return res.status(403).json({ error: 'Accès administrateur requis.' });
    }
    return next();
  } catch { return res.status(403).json({ error: 'Accès administrateur requis.' }); }
};

// Inject Firebase services so integration tests use only the local emulators.
export const createUserProfilesRouter = ({ auth, db, authenticate }) => {
  const router = express.Router();
  router.use(authenticate);

  const handle = (action) => async (req, res, next) => {
    try { await action(req, res); } catch (error) { next(error); }
  };

  // Recheck current claims: a stale ID token must not retain revoked privileges.
  const requireAdmin = createRequireAdmin(auth);

  const profileView = (id, data, account) => ({
    id,
    uid: id,
    fullName: data.fullName || data.displayName || account?.displayName || '',
    displayName: data.fullName || data.displayName || account?.displayName || '',
    email: account?.email || data.email || '',
    phoneNumber: data.phoneNumber || data.phone || '',
    semester: data.semester || '',
    role: account?.customClaims?.role || 'student',
    unlimitedAccess: account?.customClaims?.unlimitedAccess === true,
    subscriptionStatus: data.subscriptionStatus ?? data.subscription?.status ?? 'unpaid',
    subscription: {
      ...(data.subscription || {}),
      ...(Number.isFinite(deadlineMillis(subscriptionDeadline(data))) ? {
        validThrough: new Date(deadlineMillis(subscriptionDeadline(data))).toISOString().slice(0, 10),
      } : {}),
    },
    createdAt: data.createdAt?.toDate?.().toISOString() || data.createdAt || account?.metadata.creationTime || null,
    disabled: account?.disabled || false,
    accountExists: Boolean(account),
  });

  const getAccount = async (id) => {
    try { return await auth.getUser(id); }
    catch (error) { if (error.code === 'auth/user-not-found') return null; throw error; }
  };

  router.get('/', requireAdmin, handle(async (req, res) => {
    const pageSize = 100;
    let query = db.collection('users').orderBy('__name__').limit(pageSize + 1);
    if (req.query.cursor) {
      if (typeof req.query.cursor !== 'string' || req.query.cursor.includes('/')) {
        return res.status(400).json({ error: 'Curseur invalide.' });
      }
      query = query.startAfter(req.query.cursor);
    }
    const snapshot = await query.get();
    const docs = snapshot.docs.slice(0, pageSize);
    const users = await Promise.all(docs.map(async (doc) => profileView(doc.id, doc.data(), await getAccount(doc.id))));
    return res.json({ users, nextCursor: snapshot.size > pageSize ? docs.at(-1).id : null });
  }));

  router.get('/:id', handle(async (req, res) => {
    if (req.params.id !== req.user.uid) {
      const requester = await auth.getUser(req.user.uid);
      if (requester.disabled || !hasAdminAccess(requester.customClaims)) {
        return res.status(403).json({ error: 'Accès à ce profil interdit.' });
      }
    }
    const [profile, account] = await Promise.all([db.collection('users').doc(req.params.id).get(), getAccount(req.params.id)]);
    if (!profile.exists && !account) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    return res.json(profileView(req.params.id, profile.data() || {}, account));
  }));

  router.patch('/:id', requireAdmin, handle(async (req, res) => {
    const payload = req.body;
    const fields = ['role', 'subscriptionStatus', 'subscription', 'disabled', 'semester'];
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
        !Object.keys(payload).length || Object.keys(payload).some((key) => !fields.includes(key)) ||
        ('role' in payload && !roles.has(payload.role)) ||
        ('subscriptionStatus' in payload && !statuses.has(payload.subscriptionStatus)) ||
        ('disabled' in payload && typeof payload.disabled !== 'boolean') ||
        ('semester' in payload && !isSemester(payload.semester)) ||
        ('subscription' in payload && (!payload.subscription || typeof payload.subscription !== 'object' ||
          Array.isArray(payload.subscription) ||
          Object.keys(payload.subscription).some((key) => !['type', 'validThrough'].includes(key)) ||
          !plans.has(payload.subscription.type) ||
          ('validThrough' in payload.subscription && !isValidDate(payload.subscription.validThrough))))) {
      return res.status(400).json({ error: 'Modification de profil invalide.' });
    }
    if (req.params.id === req.user.uid && (payload.disabled === true || (payload.role && payload.role !== 'admin'))) {
      return res.status(409).json({ error: 'Vous ne pouvez pas désactiver votre compte ou retirer votre propre rôle admin.' });
    }
    const account = await getAccount(req.params.id);
    if (!account) return res.status(409).json({ error: 'Ce profil ne possède plus de compte de connexion. Une réconciliation est nécessaire.' });
    if (payload.role === 'admin' && !hasAdminAccess(account.customClaims)) {
      return res.status(409).json({ error: 'La plateforme conserve un administrateur unique. La création d’un autre administrateur est désactivée.' });
    }
    const profileRef = db.collection('users').doc(req.params.id);
    const updates = { updatedAt: new Date().toISOString() };
    if (payload.role) updates.role = payload.role;
    if ('semester' in payload) updates.semester = payload.semester;
    // Auth and Firestore cannot share a transaction. Restore Auth on a failed profile write.
    let updatedProfile;
    try {
      if (payload.role) await auth.setCustomUserClaims(account.uid, { ...(account.customClaims || {}), role: payload.role });
      if ('disabled' in payload) await auth.updateUser(account.uid, { disabled: payload.disabled });
      updatedProfile = await db.runTransaction(async (transaction) => {
        const current = (await transaction.get(profileRef)).data() || {};
        const update = { ...updates };
        if (payload.subscription || payload.subscriptionStatus) {
          const previousStatus = current.subscriptionStatus ?? current.subscription?.status ?? 'unpaid';
          const previousType = current.subscription?.type ?? 'free';
          const status = payload.subscriptionStatus ?? previousStatus;
          const type = payload.subscription?.type ?? previousType;
          const validThrough = payload.subscription?.validThrough;
          const oldDeadline = subscriptionDeadline(current);
          const deadline = validThrough ? Timestamp.fromDate(new Date(`${validThrough}T23:59:59.999Z`)) : oldDeadline;
          const settingPaidAccess = isPaidStatus(status) && (!isPaidStatus(previousStatus) || type !== previousType || validThrough);
          if (settingPaidAccess && (type === 'free' || !(deadline instanceof Timestamp) ||
              !(deadlineMillis(deadline) > Date.now()))) throw subscriptionError();
          const subscriptionChanged = status !== previousStatus || type !== previousType ||
            (validThrough && deadlineMillis(deadline) !== deadlineMillis(oldDeadline));
          if (subscriptionChanged) {
            update.subscriptionStatus = status;
            update.subscription = {
              ...(current.subscription || {}), status, type,
              ...(validThrough ? { validUntil: deadline } : {}),
            };
            const log = db.collection('admin').doc('subscriptionChanges').collection('events').doc();
            transaction.set(log, {
              userId: req.params.id, actorId: req.user.uid, recordedAt: Timestamp.now(),
              previous: { status: previousStatus, type: previousType, validUntil: oldDeadline },
              next: { status, type, validUntil: deadline },
            });
          }
        }
        transaction.set(profileRef, update, { merge: true });
        return { ...current, ...update };
      });
    } catch (error) {
      if (payload.role) await auth.setCustomUserClaims(account.uid, account.customClaims || {});
      if ('disabled' in payload) await auth.updateUser(account.uid, { disabled: account.disabled });
      throw error;
    }
    if (payload.disabled === true || (payload.role && payload.role !== account.customClaims?.role)) {
      await auth.revokeRefreshTokens(account.uid);
    }
    return res.json(profileView(account.uid, updatedProfile, await auth.getUser(account.uid)));
  }));

  router.use((error, req, res, next) => {
    if (error.status === 400) return res.status(400).json({ error: error.message });
    console.error('User profile API failed:', error.code || error.name);
    res.status(500).json({ error: 'Impossible de traiter le profil. Veuillez réessayer.' });
  });
  return router;
};
