import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, Check, CircleHelp, FileText, Info, MessageCircle, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import {
  buildPaymentPath,
  formatPlanAmount,
  getPlanName,
  resolvePaymentSelection,
} from '../utils/subscriptionPlans';
import '../styles/payment-page.css';

const TEXT = {
  fr: {
    title: 'Récapitulatif de votre formule',
    plans: 'Comparer les formules',
    plan: 'Formule sélectionnée',
    price: 'Tarif indicatif',
    monthly: 'Mensuel',
    annual: 'Annuel',
    duration: 'Durée',
    monthlyDuration: '1 mois',
    annualDuration: '12 mois',
    noBilling: 'Sans facturation',
    monthlyEquivalent: 'Équivalent mensuel',
    priceNote: 'Les conditions de souscription sont à confirmer avec l’équipe.',
    referenceNote: 'L’équivalent mensuel sert à comparer les tarifs.',
    unavailable: 'Le paiement en ligne est actuellement indisponible.',
    unavailableDescription: 'Contactez l’équipe pour connaître les modalités de souscription et d’activation de votre accès.',
    freeTitle: 'Votre compte gratuit',
    freeDescription: 'Le compte gratuit permet de choisir votre semestre et d’accéder à l’accueil de la plateforme.',
    noCharge: 'Aucun montant n’est débité.',
    noActivation: 'Votre accès actuel reste inchangé.',
    contact: 'Nous contacter',
    profile: 'Mon profil',
    register: 'Créer mon profil',
    invalidTitle: 'Formule introuvable',
    invalidDescription: 'Revenez à la liste pour choisir une formule disponible.',
  },
  ar: {
    title: 'ملخّص خطتك',
    plans: 'قارن الخطط',
    plan: 'الخطة المختارة',
    price: 'سعر إرشادي',
    monthly: 'شهري',
    annual: 'سنوي',
    duration: 'المدة',
    monthlyDuration: 'شهر واحد',
    annualDuration: '١٢ شهراً',
    noBilling: 'دون فوترة',
    monthlyEquivalent: 'ما يعادل شهرياً',
    priceNote: 'يجب تأكيد شروط الاشتراك مع الفريق.',
    referenceNote: 'يُستخدم المعادل الشهري لمقارنة الأسعار.',
    unavailable: 'الدفع عبر الإنترنت غير متاح حالياً.',
    unavailableDescription: 'تواصل مع الفريق لمعرفة شروط الاشتراك وكيفية تفعيل وصولك.',
    freeTitle: 'حسابك المجاني',
    freeDescription: 'يتيح لك الحساب المجاني اختيار فصلك الدراسي والوصول إلى الصفحة الرئيسية للمنصة.',
    noCharge: 'لن يُخصم أي مبلغ.',
    noActivation: 'يبقى وصولك الحالي كما هو.',
    contact: 'تواصل معنا',
    profile: 'ملفي الشخصي',
    register: 'إنشاء ملفي الشخصي',
    invalidTitle: 'لم يتم العثور على الخطة',
    invalidDescription: 'عُد إلى القائمة لاختيار إحدى الخطط المتاحة.',
  },
};

const Payment = () => {
  const { language, toggleLanguage } = useLanguage();
  const { user, loading } = useAuth();
  const { plan: planRoute } = useParams();
  const { search } = useLocation();
  const text = TEXT[language] || TEXT.fr;
  const quote = resolvePaymentSelection(planRoute, search);
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const compareLink = <Link to="/subscription" className="pay-button pay-button-secondary">{text.plans}</Link>;
  const languageSwitch = (
    <button className="pay-language-switch" type="button" lang={isArabic ? 'fr' : 'ar'} onClick={toggleLanguage}>
      {isArabic ? 'Français' : 'العربية'}
    </button>
  );

  if (!quote) {
    return (
      <div className="payment-page" dir={direction} lang={language}>
        <div className="pay-container">
          {languageSwitch}
          <section className="pay-invalid">
            <span><CircleHelp size={32} aria-hidden="true" /></span>
            <h1>{text.invalidTitle}</h1>
            <p>{text.invalidDescription}</p>
            {compareLink}
          </section>
        </div>
      </div>
    );
  }

  const { plan, billingCycle, total, monthlyEquivalent } = quote;
  const isFree = plan.id === 'free';
  const isAnnual = billingCycle === 'annual';
  const duration = isAnnual ? text.annualDuration : text.monthlyDuration;
  const PlanIcon = isFree ? UserRound : Info;

  return (
    <div className="payment-page" dir={direction} lang={language}>
      <div className="pay-container">
        {languageSwitch}
        <header className="pay-hero">
          <div>
            <h1>{text.title}</h1>
            {!isFree && <p>{text.priceNote}</p>}
          </div>
          <div className="pay-hero-art" aria-hidden="true"><FileText size={42} /></div>
        </header>

        <div className="pay-layout">
          <section className="pay-summary" aria-labelledby="pay-plan-title">
            <div className="pay-summary-header"><CalendarDays size={18} aria-hidden="true" /><h2 id="pay-plan-title">{text.plan}</h2></div>
            <div className="pay-summary-body">
              <h3>{getPlanName(plan, language)}</h3>
              <div className="pay-price">
                <span className="pay-price-label">{isFree ? text.noBilling : text.price}</span>
                <div className="pay-price-amount"><strong><bdi>{formatPlanAmount(total, language)}</bdi></strong></div>
              </div>

              {!isFree && (
                <dl className="pay-details">
                  <div><dt>{text.duration}</dt><dd>{duration}</dd></div>
                  {isAnnual && (
                    <div><dt>{text.monthlyEquivalent}</dt><dd><bdi>{formatPlanAmount(monthlyEquivalent, language)}</bdi></dd></div>
                  )}
                </dl>
              )}

              {!isFree && !plan.forceAnnual && (
                <div className="pay-cycle" role="group" aria-label={text.duration}>
                  <Link to={buildPaymentPath(plan, 'monthly')} aria-current={!isAnnual ? 'true' : undefined}>{text.monthly}</Link>
                  <Link to={buildPaymentPath(plan, 'annual')} aria-current={isAnnual ? 'true' : undefined}>{text.annual}</Link>
                </div>
              )}
            </div>
            {!isFree && isAnnual && (
              <div className="pay-summary-foot"><Info size={15} aria-hidden="true" /><p>{text.referenceNote}</p></div>
            )}
          </section>

          <section className="pay-unavailable" aria-labelledby="pay-availability-title">
            <span className="pay-status-icon"><PlanIcon size={25} aria-hidden="true" /></span>
            <h2 id="pay-availability-title">{isFree ? text.freeTitle : text.unavailable}</h2>
            <p>{isFree ? text.freeDescription : text.unavailableDescription}</p>

            {!isFree && (
              <ul className="pay-facts">
                <li><Check size={15} aria-hidden="true" />{text.noCharge}</li>
                <li><Check size={15} aria-hidden="true" />{text.noActivation}</li>
              </ul>
            )}

            <div className="pay-actions">
              {isFree ? (
                !loading && (
                  <Link to={user ? '/profile' : '/register'} className="pay-button">
                    {user ? text.profile : text.register}<ArrowRight size={16} className="pay-directional" aria-hidden="true" />
                  </Link>
                )
              ) : (
                <Link to="/contact" className="pay-button"><MessageCircle size={16} aria-hidden="true" />{text.contact}</Link>
              )}
              {compareLink}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default Payment;
