// One display catalog for the existing published offers. These amounts are
// indicative: no checkout provider or server-side billing is connected yet.
export const PAYMENT_AVAILABLE = false;
export const PLAN_CURRENCY = 'MAD';

export const SUBSCRIPTION_PLANS = Object.freeze([
  Object.freeze({ id: 'free', route: 'free', monthlyPrice: 0, annualPrice: 0, forceAnnual: false, name: Object.freeze({ fr: 'Compte gratuit', ar: 'حساب مجاني' }) }),
  Object.freeze({ id: 'student_plus', route: 'etudiant', monthlyPrice: 49, annualPrice: 490, forceAnnual: false, name: Object.freeze({ fr: 'Étudiant Plus', ar: 'طالب بلس' }) }),
  Object.freeze({ id: 'premium', route: 'premium', monthlyPrice: 79, annualPrice: 790, forceAnnual: false, name: Object.freeze({ fr: 'Premium Révision', ar: 'مراجعة بريميوم' }) }),
  Object.freeze({ id: 'annual_student', route: 'annuel', monthlyPrice: null, annualPrice: 399, forceAnnual: true, name: Object.freeze({ fr: 'Annuel Étudiant', ar: 'الخطة السنوية للطالب' }) }),
]);

const planAliases = new Map(SUBSCRIPTION_PLANS.flatMap(plan => [[plan.id, plan], [plan.route, plan]]));
planAliases.set('mensuel', planAliases.get('student_plus'));

export const getSubscriptionPlan = value => typeof value === 'string' ? planAliases.get(value.trim().toLowerCase()) || null : null;
export const getPlanName = (plan, language = 'fr') => plan?.name?.[language] || plan?.name?.fr || '';

export const getPlanQuote = (planOrId, cycle = 'monthly') => {
  const plan = getSubscriptionPlan(typeof planOrId === 'string' ? planOrId : planOrId?.id);
  if (!plan) return null;
  const billingCycle = plan.forceAnnual || cycle === 'annual' ? 'annual' : 'monthly';
  const total = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
  const annual = billingCycle === 'annual';
  return {
    plan, billingCycle, total, currency: PLAN_CURRENCY, months: annual ? 12 : 1,
    monthlyEquivalent: annual ? Math.round(total * 100 / 12) / 100 : total,
    // Only compare a formula against its own stated monthly price.
    savings: annual && plan.monthlyPrice !== null ? Math.max(0, plan.monthlyPrice * 12 - total) : null,
  };
};

export const buildPaymentPath = (planOrId, cycle = 'monthly') => {
  const quote = getPlanQuote(planOrId, cycle);
  return quote ? `/payment/${quote.plan.route}?${new URLSearchParams({ billingCycle: quote.billingCycle })}` : '/subscription';
};

export const resolvePaymentSelection = (route, search = '') => {
  const plan = getSubscriptionPlan(route);
  if (!plan) return null;
  const params = new URLSearchParams(search);
  // Amount, discounts, currency, redirect and arbitrary URL data are ignored.
  return getPlanQuote(plan, params.get('billingCycle'));
};

export const formatPlanAmount = (value, language = 'fr') => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  return new Intl.NumberFormat(language === 'ar' ? 'ar-MA' : 'fr-MA', {
    style: 'currency', currency: PLAN_CURRENCY, minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2,
  }).format(value);
};

export const getPlanFeatures = (planOrId, language = 'fr') => {
  const plan = getSubscriptionPlan(typeof planOrId === 'string' ? planOrId : planOrId?.id);
  if (!plan) return [];
  const copy = language === 'ar' ? {
    free: ['إنشاء ملفك الشخصي', 'اختيار فصلك الدراسي عند التسجيل', 'واجهة بالفرنسية والعربية'],
    paid: ['دروس وفيديوهات فصلك الدراسي', 'اختبارات ونتائج شخصية', 'بطاقات تعليمية وإنشاؤها من PDF', 'إنشاء اختبارات بالذكاء الاصطناعي', 'لوحة تحكم الطالب', 'واجهة بالفرنسية والعربية'],
  } : {
    free: ['Création de votre profil', 'Choix initial de votre semestre', 'Interface français / arabe'],
    paid: ['Cours et vidéos de votre semestre', 'Quiz et résultats personnels', 'Flashcards et création depuis PDF', 'Génération de quiz avec l’IA', 'Tableau de bord étudiant', 'Interface français / arabe'],
  };
  return copy[plan.id === 'free' ? 'free' : 'paid'];
};
