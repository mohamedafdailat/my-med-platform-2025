import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, Check, ChevronDown, CircleHelp, FileText, GraduationCap, Info, Layers, MessageCircle, Sparkles, UserRound } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { SUBSCRIPTION_PLANS, PAYMENT_AVAILABLE, getPlanName, getPlanQuote, buildPaymentPath, formatPlanAmount, getPlanFeatures } from '../utils/subscriptionPlans';
import '../styles/subscription.css';

const TEXT = {
  fr: {
    eyebrow: 'VOTRE PARCOURS · VOTRE RYTHME',
    title: 'Choisissez une formule adaptée à votre rythme',
    subtitle: 'Un espace pour réunir vos cours, vos vidéos, vos quiz et vos flashcards. Prenez le temps de comparer les formules pour vos révisions médicales.',
    compare: 'Comparer les formules', contact: 'Nous contacter',
    heroNote: 'Un choix clair pour la suite de vos révisions.',
    heroAsideTitle: 'Votre parcours commence ici.',
    heroAsideDescription: 'Un profil, votre semestre et vos ressources de révision réunis au même endroit.',
    heroStep1: 'Créez votre profil', heroStep2: 'Retrouvez votre semestre', heroStep3: 'Révisez avec vos outils',
    heroAsideFoot: 'Les outils de révision nécessitent un accès activé.',
    unavailableTitle: 'Le paiement en ligne est actuellement indisponible.',
    unavailableText: 'Vous pouvez comparer les tarifs et consulter un récapitulatif. Ces pages ne prélèvent aucune somme et n’activent pas d’accès payant.',
    pricingEyebrow: 'LES FORMULES', pricingTitle: 'Des tarifs lisibles. Un choix éclairé.',
    pricingSubtitle: 'Montants indicatifs en dirhams marocains. Les conditions de souscription sont à confirmer avec l’équipe.',
    billingLabel: 'Affichage des tarifs', monthly: 'Mensuel', annual: 'Annuel',
    billingNote: 'Annuel Étudiant reste une formule annuelle, quel que soit l’affichage choisi.',
    indicative: 'Tarif indicatif', perMonth: 'par mois', perYear: 'pour 12 mois', noBilling: 'Sans formule payante',
    monthlyReference: 'Repère mensuel', referenceNote: 'Le montant annuel est affiché au-dessus.',
    freeDescription: 'Pour créer votre profil et découvrir l’accueil de la plateforme.',
    studentDescription: 'Une durée mensuelle ou annuelle à comparer pour vos révisions.',
    premiumDescription: 'Les mêmes outils actuels, avec des modalités à préciser avec l’équipe.',
    annualDescription: 'Une formule annuelle pour lire votre budget sur douze mois.',
    freeTag: 'Profil & accueil', flexibleTag: 'Mensuel ou annuel', annualTag: 'Annuel uniquement',
    recap: 'Voir le récapitulatif', createProfile: 'Créer mon profil', profile: 'Accéder à mon profil',
    includedFree: 'Pour commencer', includedPaid: 'Après activation de votre accès',
    freeFoot: 'Les cours, vidéos, quiz et flashcards nécessitent un accès payant activé.',
    paidFoot: 'Contenus disponibles selon le semestre de votre profil.',
    sameToolsTitle: 'Les mêmes outils de révision actuellement.',
    sameToolsDescription: 'Les trois formules payantes donnent aujourd’hui accès aux mêmes outils. Les différences de quotas, d’avantages ou de conditions ne sont pas définies ici : confirmez-les avec l’équipe avant toute souscription.',
    comparisonEyebrow: 'EN UN COUP D’ŒIL', comparisonTitle: 'Ce que vous pouvez retrouver',
    comparisonDescription: 'Votre semestre et l’activation de votre accès déterminent les ressources disponibles.',
    comparisonCaption: 'Comparatif des formules et des conditions d’accès actuelles',
    comparisonScroll: 'Faites défiler le tableau pour comparer toutes les formules.',
    comparisonFeature: 'Votre accès', profileRow: 'Profil et accueil', toolsRow: 'Cours, vidéos, quiz, flashcards', scopeRow: 'Périmètre des contenus', durationRow: 'Durée affichée',
    available: 'Disponible', activationRequired: 'Accès payant requis', afterActivation: 'Après activation', homeOnly: 'Accueil', yourSemester: 'Semestre du profil', noPaidDuration: 'Sans facturation', monthDuration: '1 mois', yearDuration: '12 mois',
    faqEyebrow: 'LES RÉPONSES UTILES', faqTitle: 'Avant de faire votre choix',
    faqDescription: 'Quelques repères pour comprendre les formules et les accès.',
    faqs: [
      { question: 'Puis-je déjà payer et activer une formule en ligne ?', answer: 'Le paiement en ligne est actuellement indisponible. Le récapitulatif présente uniquement votre choix et son tarif indicatif. Pour connaître les modalités disponibles, contactez l’équipe. Choisir une formule sur ces pages ne modifie pas votre accès.' },
      { question: 'Que permet le compte gratuit ?', answer: 'Il permet de créer votre profil et de découvrir l’accueil de la plateforme. Les cours, vidéos, quiz et flashcards nécessitent un accès payant activé.' },
      { question: 'Quelle différence entre Étudiant Plus et Premium Révision ?', answer: 'Les mêmes outils sont actuellement accessibles avec un accès payant activé. Aucun quota supérieur ni avantage exclusif Premium n’est annoncé ici. Les différences et conditions des formules sont à confirmer avec l’équipe.' },
      { question: 'Ai-je accès aux contenus de tous les semestres ?', answer: 'L’accès aux ressources dépend du semestre renseigné dans votre profil et des contenus disponibles pour celui-ci. Le choix d’une formule ne donne pas automatiquement accès aux autres semestres.' },
      { question: 'Comment lire les tarifs annuels ?', answer: 'Le montant annuel affiché correspond à douze mois. Le repère mensuel est un calcul de comparaison, pas un prélèvement mensuel. Annuel Étudiant reste annuel même lorsque l’affichage Mensuel est sélectionné. Les modalités de souscription et de renouvellement sont à confirmer avec l’équipe.' },
      { question: 'J’ai déjà un accès actif : que change cette page ?', answer: 'Consulter les offres ou ouvrir un récapitulatif ne modifie pas votre accès actuel. Vous pouvez retrouver vos ressources et votre profil depuis votre espace étudiant.' },
    ],
    contactTitle: 'Besoin d’y voir plus clair ?',
    contactDescription: 'Une question sur la durée, les ressources ou l’activation de votre accès ? Consultez les coordonnées de l’équipe pour préparer votre choix.',
    accountLink: 'Mon espace étudiant', registerLink: 'Créer mon profil gratuitement',
    legalPrefix: 'Consultez nos', terms: 'conditions d’utilisation', legalAnd: 'et notre', privacy: 'politique de confidentialité',
  },
  ar: {
    eyebrow: 'مسارك · وتيرتك', title: 'اختر الخطة المناسبة لطريقة دراستك',
    subtitle: 'فضاء يجمع دروسك وفيديوهاتك واختباراتك وبطاقاتك. خذ وقتك لمقارنة الخطط المناسبة لمراجعاتك الطبية.',
    compare: 'قارن الخطط', contact: 'تواصل معنا', heroNote: 'اختيار واضح للخطوة التالية في مراجعاتك.',
    heroAsideTitle: 'يبدأ مسارك هنا.', heroAsideDescription: 'ملفك الشخصي وفصلك الدراسي وموارد مراجعاتك في مكان واحد.',
    heroStep1: 'أنشئ ملفك الشخصي', heroStep2: 'حدّد فصلك الدراسي', heroStep3: 'راجع باستخدام أدواتك',
    heroAsideFoot: 'تتطلّب أدوات المراجعة تفعيل الوصول.',
    unavailableTitle: 'الدفع عبر الإنترنت غير متاح حالياً.',
    unavailableText: 'يمكنك مقارنة الأسعار والاطّلاع على الملخّص. لا تخصم هذه الصفحات أي مبلغ ولا تفعّل الوصول المدفوع.',
    pricingEyebrow: 'الخطط', pricingTitle: 'أسعار واضحة. اختيار مدروس.',
    pricingSubtitle: 'المبالغ إرشادية بالدرهم المغربي. يجب تأكيد شروط الاشتراك مع الفريق.',
    billingLabel: 'عرض الأسعار', monthly: 'شهري', annual: 'سنوي',
    billingNote: 'تبقى الخطة السنوية للطالب سنوية، مهما كانت طريقة العرض المختارة.',
    indicative: 'سعر إرشادي', perMonth: 'شهرياً', perYear: 'لمدة ١٢ شهراً', noBilling: 'دون خطة مدفوعة',
    monthlyReference: 'مؤشّر شهري للمقارنة', referenceNote: 'المبلغ السنوي معروض أعلاه.',
    freeDescription: 'لإنشاء ملفك الشخصي واكتشاف الصفحة الرئيسية للمنصة.',
    studentDescription: 'قارن مدة شهرية أو سنوية تناسب مراجعاتك.',
    premiumDescription: 'الأدوات الحالية نفسها، مع شروط يجب توضيحها مع الفريق.',
    annualDescription: 'خطة سنوية لقراءة ميزانيتك على مدى اثني عشر شهراً.',
    freeTag: 'الملف والصفحة الرئيسية', flexibleTag: 'شهري أو سنوي', annualTag: 'سنوي فقط',
    recap: 'عرض الملخّص', createProfile: 'إنشاء ملفي الشخصي', profile: 'الانتقال إلى ملفي',
    includedFree: 'للبداية', includedPaid: 'بعد تفعيل الوصول',
    freeFoot: 'تتطلّب الدروس والفيديوهات والاختبارات والبطاقات تفعيل وصول مدفوع.',
    paidFoot: 'الموارد المتاحة مرتبطة بالفصل الدراسي في ملفك.',
    sameToolsTitle: 'أدوات المراجعة الحالية نفسها.',
    sameToolsDescription: 'تتيح الخطط المدفوعة الثلاث حالياً الأدوات نفسها. لا تُحدّد هنا حصص استخدام أو مزايا أو شروط مختلفة: أكّدها مع الفريق قبل أي اشتراك.',
    comparisonEyebrow: 'في لمحة', comparisonTitle: 'ما الذي يمكنك الاستفادة منه؟',
    comparisonDescription: 'يحدّد فصلك الدراسي وتفعيل وصولك الموارد المتاحة لك.',
    comparisonCaption: 'مقارنة الخطط وشروط الوصول الحالية',
    comparisonScroll: 'مرّر الجدول لمقارنة جميع الخطط.', comparisonFeature: 'وصولك',
    profileRow: 'الملف والصفحة الرئيسية', toolsRow: 'الدروس والفيديوهات والاختبارات والبطاقات', scopeRow: 'نطاق الموارد', durationRow: 'المدة المعروضة',
    available: 'متاح', activationRequired: 'يتطلّب وصولاً مدفوعاً', afterActivation: 'بعد التفعيل', homeOnly: 'الصفحة الرئيسية', yourSemester: 'الفصل الدراسي في الملف', noPaidDuration: 'دون فوترة', monthDuration: 'شهر واحد', yearDuration: '١٢ شهراً',
    faqEyebrow: 'إجابات مفيدة', faqTitle: 'قبل اختيار خطتك', faqDescription: 'معلومات تساعدك على فهم الخطط والوصول إلى الموارد.',
    faqs: [
      { question: 'هل يمكنني الدفع وتفعيل خطة عبر الإنترنت الآن؟', answer: 'الدفع عبر الإنترنت غير متاح حالياً. يعرض الملخّص اختيارك وسعره الإرشادي فقط. تواصل مع الفريق لمعرفة الشروط المتاحة. اختيار خطة في هذه الصفحات لا يغيّر وصولك.' },
      { question: 'ماذا يتيح الحساب المجاني؟', answer: 'يتيح إنشاء ملفك الشخصي واكتشاف الصفحة الرئيسية. تتطلّب الدروس والفيديوهات والاختبارات والبطاقات تفعيل وصول مدفوع.' },
      { question: 'ما الفرق بين طالب بلس ومراجعة بريميوم؟', answer: 'تتاح الأدوات نفسها حالياً عند تفعيل الوصول المدفوع. لا تُعلن هنا حصص استخدام أكبر أو مزايا حصرية لبريميوم. يجب تأكيد اختلافات الخطط وشروطها مع الفريق.' },
      { question: 'هل أصل إلى موارد جميع الفصول الدراسية؟', answer: 'يرتبط الوصول إلى الموارد بالفصل الدراسي المسجّل في ملفك وبالمحتوى المتاح له. لا يمنح اختيار خطة الوصول تلقائياً إلى الفصول الأخرى.' },
      { question: 'كيف أقرأ الأسعار السنوية؟', answer: 'يقابل المبلغ السنوي المعروض اثني عشر شهراً. المؤشّر الشهري حساب للمقارنة وليس خصماً شهرياً. تبقى الخطة السنوية للطالب سنوية حتى عند اختيار العرض الشهري. يجب تأكيد شروط الاشتراك والتجديد مع الفريق.' },
      { question: 'لديّ وصول مفعّل: ماذا تغيّر هذه الصفحة؟', answer: 'الاطّلاع على العروض أو فتح ملخّص لا يغيّر وصولك الحالي. يمكنك العودة إلى مواردك وملفك من فضاء الطالب.' },
    ],
    contactTitle: 'هل تحتاج إلى توضيح؟', contactDescription: 'هل لديك سؤال عن المدة أو الموارد أو تفعيل الوصول؟ اطّلع على بيانات التواصل مع الفريق لاختيار ما يناسبك.',
    accountLink: 'فضاء الطالب', registerLink: 'إنشاء ملفي مجاناً',
    legalPrefix: 'اطّلع على', terms: 'شروط الاستخدام', legalAnd: 'و', privacy: 'سياسة الخصوصية',
  },
};

const PLAN_APPEARANCE = {
  free: { icon: UserRound, description: 'freeDescription', tag: 'freeTag' },
  student_plus: { icon: BookOpen, description: 'studentDescription', tag: 'flexibleTag' },
  premium: { icon: Layers, description: 'premiumDescription', tag: 'flexibleTag' },
  annual_student: { icon: CalendarDays, description: 'annualDescription', tag: 'annualTag' },
};

const Subscription = () => {
  const { language, toggleLanguage } = useLanguage();
  const { user } = useAuth();
  const [billingCycle, setBillingCycle] = useState('monthly');
  const text = TEXT[language] || TEXT.fr;
  const isRTL = language === 'ar';
  const quotes = SUBSCRIPTION_PLANS.map(plan => getPlanQuote(plan, billingCycle));
  const comparisonRows = [
    { label: text.profileRow, value: () => text.available, check: true },
    { label: text.toolsRow, value: quote => quote.plan.id === 'free' ? text.activationRequired : text.afterActivation },
    { label: text.scopeRow, value: quote => quote.plan.id === 'free' ? text.homeOnly : text.yourSemester },
    { label: text.durationRow, value: quote => quote.plan.id === 'free' ? text.noPaidDuration : quote.billingCycle === 'annual' ? text.yearDuration : text.monthDuration },
  ];

  return (
    <div className="subscription-page" dir={isRTL ? 'rtl' : 'ltr'} lang={language}>
      <div className="sp-shell">
        <button className="sp-language-switch" type="button" lang={isRTL ? 'fr' : 'ar'} onClick={toggleLanguage}>
          {isRTL ? 'Français' : 'العربية'}
        </button>
        <header className="sp-hero">
          <div className="sp-hero-copy">
            <span className="sp-eyebrow"><GraduationCap size={16} aria-hidden="true" />{text.eyebrow}</span>
            <h1>{text.title}</h1><p>{text.subtitle}</p>
            <div className="sp-hero-actions"><a href="#subscription-plans" className="sp-button sp-button-light">{text.compare}<ArrowRight size={16} className="sp-directional" aria-hidden="true" /></a><NavLink to="/contact" className="sp-hero-contact"><MessageCircle size={16} aria-hidden="true" />{text.contact}</NavLink></div>
            <span className="sp-hero-note">{text.heroNote}</span>
          </div>
          <aside className="sp-hero-aside" aria-label={text.heroAsideTitle}>
            <span className="sp-aside-symbol"><Sparkles size={23} aria-hidden="true" /></span><h2>{text.heroAsideTitle}</h2><p>{text.heroAsideDescription}</p>
            <ol>{[text.heroStep1, text.heroStep2, text.heroStep3].map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
            <small>{text.heroAsideFoot}</small>
          </aside>
        </header>

        {!PAYMENT_AVAILABLE && <section className="sp-availability" aria-labelledby="sp-availability-title"><span className="sp-availability-icon"><Info size={21} aria-hidden="true" /></span><div><h2 id="sp-availability-title">{text.unavailableTitle}</h2><p>{text.unavailableText}</p></div><NavLink to="/contact">{text.contact}<ArrowRight size={15} className="sp-directional" aria-hidden="true" /></NavLink></section>}

        <section className="sp-pricing" id="subscription-plans" aria-labelledby="sp-plans-title">
          <div className="sp-pricing-header"><div className="sp-section-heading"><span className="sp-kicker">{text.pricingEyebrow}</span><h2 id="sp-plans-title">{text.pricingTitle}</h2><p>{text.pricingSubtitle}</p></div><div className="sp-billing" role="group" aria-label={text.billingLabel}><button id="billing-monthly" type="button" aria-pressed={billingCycle === 'monthly'} onClick={() => setBillingCycle('monthly')}>{text.monthly}</button><button id="billing-annual" type="button" aria-pressed={billingCycle === 'annual'} onClick={() => setBillingCycle('annual')}>{text.annual}</button></div></div>
          <p className="sp-billing-note"><CalendarDays size={14} aria-hidden="true" />{text.billingNote}</p>
          <div className="sp-plan-grid">
            {quotes.map(quote => {
              const { plan } = quote;
              const appearance = PLAN_APPEARANCE[plan.id];
              const Icon = appearance.icon;
              const name = getPlanName(plan, language);
              const free = plan.id === 'free';
              const cta = free ? user ? text.profile : text.createProfile : text.recap;
              const href = free ? user ? '/profile' : '/register' : buildPaymentPath(plan, billingCycle);
              return <article key={plan.id} className={`sp-plan sp-plan-${plan.id}`} data-plan-id={plan.id} aria-labelledby={`sp-plan-title-${plan.id}`}>
                <div className="sp-plan-top"><span className="sp-plan-icon"><Icon size={22} aria-hidden="true" /></span><span className="sp-plan-tag">{text[appearance.tag]}</span></div>
                <h3 id={`sp-plan-title-${plan.id}`}>{name}</h3><p className="sp-plan-description">{text[appearance.description]}</p>
                <div className="sp-price"><span>{free ? text.noBilling : text.indicative}</span><strong><bdi>{formatPlanAmount(quote.total, language)}</bdi></strong><span>{free ? text.freeTag : quote.billingCycle === 'annual' ? text.perYear : text.perMonth}</span></div>
                <div className="sp-price-reference">{!free && quote.billingCycle === 'annual' && <p>{text.monthlyReference} : <bdi>{formatPlanAmount(quote.monthlyEquivalent, language)}</bdi><span>{text.referenceNote}</span></p>}</div>
                <NavLink to={href} className={`sp-button ${free ? 'sp-button-secondary' : 'sp-button-primary'}`} data-plan-checkout={plan.id} aria-label={`${cta} : ${name}`}>{cta}<ArrowRight size={15} className="sp-directional" aria-hidden="true" /></NavLink>
                <div className="sp-plan-included"><h4>{free ? text.includedFree : text.includedPaid}</h4><ul>{getPlanFeatures(plan, language).map(feature => <li key={feature}><Check size={15} aria-hidden="true" /><span>{feature}</span></li>)}</ul></div>
                <p className="sp-plan-foot">{free ? text.freeFoot : text.paidFoot}</p>
              </article>;
            })}
          </div>
          <div className="sp-tools-note"><span><Layers size={21} aria-hidden="true" /></span><div><h3>{text.sameToolsTitle}</h3><p>{text.sameToolsDescription}</p></div></div>
        </section>

        <section className="sp-comparison-section" id="subscription-comparison" aria-labelledby="sp-comparison-title">
          <div className="sp-section-heading"><span className="sp-kicker">{text.comparisonEyebrow}</span><h2 id="sp-comparison-title">{text.comparisonTitle}</h2><p>{text.comparisonDescription}</p></div>
          <p className="sp-comparison-hint" id="sp-comparison-hint">{text.comparisonScroll}</p>
          <div className="sp-comparison-scroll" tabIndex={0} role="region" aria-label={text.comparisonCaption} aria-describedby="sp-comparison-hint">
            <table className="sp-comparison"><caption className="sp-sr-only">{text.comparisonCaption}</caption><thead><tr><th scope="col">{text.comparisonFeature}</th>{quotes.map(quote => <th scope="col" key={quote.plan.id}><span>{getPlanName(quote.plan, language)}</span><strong><bdi>{formatPlanAmount(quote.total, language)}</bdi></strong><small>{quote.plan.id === 'free' ? text.noPaidDuration : quote.billingCycle === 'annual' ? text.perYear : text.perMonth}</small></th>)}</tr></thead><tbody>{comparisonRows.map(row => <tr key={row.label}><th scope="row">{row.label}</th>{quotes.map(quote => <td key={quote.plan.id}>{row.check && <Check size={14} aria-hidden="true" />}<span>{row.value(quote)}</span></td>)}</tr>)}</tbody></table>
          </div>
        </section>

        <section className="sp-faq-section" id="subscription-faq" aria-labelledby="sp-faq-title"><div className="sp-section-heading"><span className="sp-kicker"><CircleHelp size={15} aria-hidden="true" />{text.faqEyebrow}</span><h2 id="sp-faq-title">{text.faqTitle}</h2><p>{text.faqDescription}</p></div><div className="sp-faq-list">{text.faqs.map((faq, index) => <details key={index} data-faq-id={index}><summary>{faq.question}<ChevronDown size={18} aria-hidden="true" /></summary><p>{faq.answer}</p></details>)}</div></section>

        <section className="sp-contact-card" aria-labelledby="sp-contact-title"><span className="sp-contact-icon"><MessageCircle size={27} aria-hidden="true" /></span><div><h2 id="sp-contact-title">{text.contactTitle}</h2><p>{text.contactDescription}</p></div><NavLink to="/contact" className="sp-button sp-button-light">{text.contact}<ArrowRight size={16} className="sp-directional" aria-hidden="true" /></NavLink></section>
        <footer className="sp-footer"><p><FileText size={14} aria-hidden="true" /><span>{text.legalPrefix} <NavLink to="/terms">{text.terms}</NavLink> {text.legalAnd} <NavLink to="/privacy">{text.privacy}</NavLink>.</span></p><NavLink to={user ? '/dashboard' : '/register'}>{user ? text.accountLink : text.registerLink}<ArrowRight size={14} className="sp-directional" aria-hidden="true" /></NavLink></footer>
      </div>
    </div>
  );
};

export default Subscription;
