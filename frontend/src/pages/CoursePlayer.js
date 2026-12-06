import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, NavLink } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { db } from '../firebase/config';
import { useAuth } from '../contexts/AuthContext';
import { getVisibleDocuments } from '../services/contentService';
import { getCourseProgress, saveCourseProgress } from '../services/courseProgressService';
import { getModuleResources } from '../services/moduleResources';
import { resolveMediaUrl, isProtectedMedia } from '../services/mediaService';
import { hasAdminAccess } from '../utils/access';
import { getCourseModules, summarizeCourseProgress } from '../utils/courseProgress';
import {
  doc,
  getDoc,
} from 'firebase/firestore';

const RESOURCE_LABELS = {
  fr: { heading: 'Ressources du module', video: 'Vidéo', quiz: 'Quiz', qcm: 'QCM', flashcard: 'Fiches de révision' },
  ar: { heading: 'موارد الوحدة', video: 'فيديو', quiz: 'اختبار', qcm: 'اختبار متعدد الخيارات', flashcard: 'بطاقات المراجعة' },
};

const CoursePlayer = () => {
  const { id } = useParams();
  const { user } = useAuth();
  return <CourseView key={JSON.stringify([user?.uid, id])} id={id} user={user} />;
};

const CourseView = ({ id, user }) => {
  const { language } = useLanguage();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState(null);
  const [relatedCourses, setRelatedCourses] = useState([]);
  const [completedModules, setCompletedModules] = useState([]);
  const [progressError, setProgressError] = useState(false);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [linkedResources, setLinkedResources] = useState({ key: '', items: [] });

  const isRTL = language === 'ar';

  const getLocalizedText = useCallback(
    (value, fallback = '') => {
      if (!value) return fallback;
      if (typeof value === 'string') return value;
      return value?.[language] || value?.fr || value?.ar || fallback;
    },
    [language]
  );

  const normalizeDate = (value) => {
    if (!value) return null;
    if (typeof value?.toDate === 'function') return value.toDate();

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const formatDate = useCallback(
    (value) => {
      const date = normalizeDate(value);
      if (!date) return '';

      return date.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'ar-MA', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    },
    [language]
  );

  const getCategoryLabel = useCallback(
    (category) => {
      const categories = {
        anatomy: language === 'fr' ? 'Anatomie' : 'تشريح',
        physiology: language === 'fr' ? 'Physiologie' : 'فسيولوجيا',
        pharmacology: language === 'fr' ? 'Pharmacologie' : 'علم الصيدلة',
        pathology: language === 'fr' ? 'Pathologie' : 'علم الأمراض',
        surgery: language === 'fr' ? 'Chirurgie' : 'جراحة',
      };

      return categories[category] || category || '';
    },
    [language]
  );

  const uid = user?.uid;
  const semester = user?.semester;
  const role = user?.customClaims?.role;
  const adminAccessVersion = user?.customClaims?.adminAccessVersion;
  const unlimitedAccess = user?.customClaims?.unlimitedAccess;
  const administrator = hasAdminAccess(user?.customClaims);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setProgressError(false);
    setRelatedCourses([]);

    const fetchCourse = async () => {
      try {
        const courseDoc = await getDoc(doc(db, 'courses', id));
        if (!active) return;
        if (!courseDoc.exists()) {
          setError('not-found');
          return;
        }

        const courseData = { ...courseDoc.data(), id: courseDoc.id };
        if (courseData.status === 'inactive' && !administrator) {
          setError('inactive');
          return;
        }

        const courseModules = getCourseModules(courseData);
        const [pdf, saved] = await Promise.all([
          resolveMediaUrl('courses', id, courseData.pdfUrl, courseData.pdfStoragePath || courseData.filePath)
            .then((url) => ({ url, unavailable: false }), () => ({ url: null, unavailable: true })),
          uid && courseModules.length ? getCourseProgress(uid, id).catch(() => undefined) : null,
        ]);
        if (!active) return;
        const { resumeModule } = summarizeCourseProgress(courseModules, saved);
        setCourse({ ...courseData, resolvedPdfUrl: pdf.url, pdfUnavailable: pdf.unavailable });
        setSelectedModuleId(resumeModule?.id || null);
        setCompletedModules(Array.isArray(saved?.completedModuleIds) ? saved.completedModuleIds : []);
        if (saved === undefined) setProgressError(true);
        else if (uid && resumeModule) {
          saveCourseProgress(uid, id, resumeModule.id).catch(() => {
            if (active) setProgressError(true);
          });
        }

        if (courseData.category) {
          const accessUser = { uid, semester, customClaims: { role, adminAccessVersion, unlimitedAccess } };
          getVisibleDocuments('courses', accessUser, { category: courseData.category, limit: 4 }).then((documents) => {
            if (!active) return;
            setRelatedCourses(documents
              .map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }))
              .filter((related) => related.id !== id && related.category === courseData.category && related.status !== 'inactive')
              .slice(0, 3));
          }).catch((err) => console.error('Error fetching related courses:', err));
        }
      } catch (err) {
        if (active) {
          console.error('Error fetching course:', err);
          setError('load');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchCourse();
    return () => { active = false; };
  }, [id, uid, semester, role, adminAccessVersion, unlimitedAccess, administrator]);

  const modules = useMemo(() => getCourseModules(course).map((module, index) => {
    const pdfUrl = module.pdfUrl || module.fileUrl || null;
    const videoUrl = module.videoUrl || module.youtubeUrl || null;
    return {
      id: module.id,
      videoId: module.videoId,
      quizId: module.quizId,
      qcmId: module.qcmId,
      flashcardId: module.flashcardId,
      title: getLocalizedText(module.title, isRTL ? `الوحدة ${index + 1}` : `Module ${index + 1}`),
      content: getLocalizedText(module.content),
      courseDocument: module.courseDocument,
      pdfUrl: isProtectedMedia(pdfUrl) ? null : pdfUrl,
      videoUrl: isProtectedMedia(videoUrl) ? null : videoUrl,
    };
  }), [course, isRTL, getLocalizedText]);
  const selectedModule = Math.max(0, modules.findIndex((module) => module.id === selectedModuleId));
  const currentModule = modules[selectedModule];
  const { completed, percent: progress } = summarizeCourseProgress(modules, { completedModuleIds: completedModules });
  const { videoId, quizId, qcmId, flashcardId } = currentModule || {};
  const resourcesKey = JSON.stringify([uid, semester, role, adminAccessVersion, unlimitedAccess, currentModule?.id, videoId, quizId, qcmId, flashcardId]);
  const availableResources = linkedResources.key === resourcesKey ? linkedResources.items : [];
  const resourceLabels = RESOURCE_LABELS[isRTL ? 'ar' : 'fr'];

  useEffect(() => {
    if (!uid || !(videoId || quizId || qcmId || flashcardId)) return undefined;
    let active = true;
    getModuleResources({ videoId, quizId, qcmId, flashcardId }).then((items) => {
      if (active) setLinkedResources({ key: resourcesKey, items });
    });
    return () => { active = false; };
  }, [resourcesKey, uid, videoId, quizId, qcmId, flashcardId]);

  const handleModuleSelect = async (moduleId) => {
    setSelectedModuleId(moduleId);
    setProgressError(false);
    try {
      await saveCourseProgress(uid, id, moduleId);
    } catch {
      setProgressError(true);
    }
  };

  const handleModuleComplete = async (moduleId) => {
    setSavingCompletion(true);
    setProgressError(false);
    try {
      await saveCourseProgress(uid, id, moduleId, { complete: true });
      setCompletedModules((previous) => [...new Set([...previous, moduleId])]);
    } catch {
      setProgressError(true);
    } finally {
      setSavingCompletion(false);
    }
  };

  const getModulePreview = (module) => {
    const content = module?.content || module?.title || '';
    return content.length > 55 ? `${content.substring(0, 55)}...` : content;
  };

  if (loading) {
    return (
      <div className="page-container">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-3/4 mb-4" />
          <div className="h-4 bg-gray-200 rounded w-1/2 mb-8" />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2">
              <div className="h-64 bg-gray-200 rounded-lg mb-6" />
              <div className="h-32 bg-gray-200 rounded-lg" />
            </div>
            <div className="h-96 bg-gray-200 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-container text-center">
        <div className="max-w-md mx-auto">
          <svg
            className="w-16 h-16 text-red-400 mx-auto mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>

          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {language === 'fr' ? 'Cours non trouvé' : 'الدورة غير موجودة'}
          </h2>

          <p className="text-red-500 mb-6">{({
            'not-found': isRTL ? 'الدورة غير موجودة.' : 'Cours non trouvé.',
            inactive: isRTL ? 'الدورة غير نشطة.' : 'Cours non actif.',
            load: isRTL ? 'خطأ أثناء تحميل الدورة.' : 'Erreur lors du chargement du cours.',
          })[error]}</p>

          <div className="space-y-3">
            <NavLink
              to="/courses"
              className="block bg-blue-600 hover:bg-blue-700 text-white py-2 px-4 rounded-lg transition-colors duration-200"
            >
              {language === 'fr' ? 'Retour aux cours' : 'العودة إلى الدورات'}
            </NavLink>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="block w-full bg-gray-200 hover:bg-gray-300 text-gray-800 py-2 px-4 rounded-lg transition-colors duration-200"
            >
              {language === 'fr' ? 'Recharger la page' : 'إعادة تحميل الصفحة'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="page-container text-center">
        <p className="text-gray-500">
          {language === 'fr' ? 'Cours non disponible' : 'الدورة غير متاحة'}
        </p>

        <NavLink to="/courses" className="btn-primary mt-4 inline-block">
          {language === 'fr' ? 'Retour aux cours' : 'العودة إلى الدورات'}
        </NavLink>
      </div>
    );
  }

  const published = course.editorialStatus === undefined || course.editorialStatus === 'published';
  const sourceReference = published && typeof course.sourceReference === 'string' ? course.sourceReference.trim() : '';
  const verifiedOn = published && typeof course.verifiedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(course.verifiedOn)
    ? formatDate(`${course.verifiedOn}T00:00:00`)
    : '';

  return (
    <div className={`page-container ${isRTL ? 'rtl' : 'ltr'}`} dir={isRTL ? 'rtl' : 'ltr'} lang={language}>
      <nav className="mb-6">
        <div className="flex items-center space-x-2 text-sm text-gray-600">
          <NavLink to="/courses" className="hover:text-blue-600">
            {language === 'fr' ? 'Cours' : 'الدورات'}
          </NavLink>
          <span>/</span>
          <span className="font-medium text-gray-900">
            {getLocalizedText(course.title)}
          </span>
        </div>
      </nav>

      <div className="bg-gradient-to-r from-blue-600 to-blue-800 text-white rounded-lg p-6 mb-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between">
          <div className="mb-4 md:mb-0">
            <div className="flex items-center space-x-2 mb-2">
              {course.category && (
                <span className="bg-blue-500 bg-opacity-50 px-2 py-1 rounded-full text-xs font-medium">
                  {getCategoryLabel(course.category)}
                </span>
              )}

              {course.createdAt && (
                <span className="text-blue-200 text-sm">
                  {formatDate(course.createdAt)}
                </span>
              )}
            </div>

            <h1 className="text-3xl font-bold mb-2">
              {getLocalizedText(course.title)}
            </h1>

            <p className="text-blue-100 text-lg">
              {getLocalizedText(course.description)}
            </p>
          </div>

          <div className="text-end">
            <div className="text-2xl font-bold mb-1">{modules.length}</div>
            <div className="text-blue-200 text-sm">
              {language === 'fr'
                ? `Module${modules.length > 1 ? 's' : ''}`
                : 'وحدة'}
            </div>

            <div className="mt-2">
              <div className="text-sm text-blue-200 mb-1">
                {language === 'fr' ? 'Progression' : 'التقدم'}: {progress}%
              </div>

              <div className="w-32 bg-blue-400 bg-opacity-30 rounded-full h-2">
                <div
                  className="bg-white h-2 rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {progressError && (
            <p className="mb-4 text-sm text-red-700" role="status">
              {isRTL ? 'تعذّرت مزامنة تقدّمك. أعد المحاولة.' : 'Impossible de synchroniser votre progression. Réessayez.'}
            </p>
          )}
          {course.pdfUnavailable && (
            <p className="mb-4 text-sm text-red-700" role="status">
              {isRTL ? 'تعذّر تحميل وثيقة الدورة.' : 'Le document du cours est temporairement indisponible.'}
            </p>
          )}
          {course.resolvedPdfUrl && (
            <div className="bg-white rounded-lg shadow-md mb-6">
              <div className="p-4 border-b border-gray-200">
                <h3 className="text-lg font-semibold flex items-center">
                  <svg
                    className="w-5 h-5 mr-2 text-red-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                    />
                  </svg>
                  {language === 'fr' ? 'Document du cours' : 'وثيقة الدورة'}
                </h3>
              </div>

              <div className="p-4">
                <iframe
                  src={course.resolvedPdfUrl}
                  className="w-full h-96 border-0 rounded"
                  title={getLocalizedText(course.title)}
                />

                <div className="flex items-center justify-between mt-4">
                  <a
                    href={course.resolvedPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-blue-600 hover:text-blue-800 text-sm font-medium"
                  >
                    {language === 'fr'
                      ? 'Ouvrir dans un nouvel onglet'
                      : 'فتح في علامة تبويب جديدة'}
                  </a>

                  <a
                    href={course.resolvedPdfUrl}
                    download
                    className="inline-flex items-center bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors duration-200"
                  >
                    {language === 'fr' ? 'Télécharger' : 'تحميل'}
                  </a>
                </div>
              </div>
            </div>
          )}

          {currentModule ? (
            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between mb-4 gap-4">
                <div>
                  <h3 className="text-xl font-semibold">
                    {currentModule.title}
                  </h3>
                  <p className="text-sm text-gray-500">
                    {language === 'fr'
                      ? `Module ${selectedModule + 1} sur ${modules.length}`
                      : `الوحدة ${selectedModule + 1} من ${modules.length}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleModuleComplete(currentModule.id)}
                  disabled={savingCompletion || completed.has(currentModule.id) || (currentModule.courseDocument && course.pdfUnavailable)}
                  className={`text-sm font-medium flex items-center ${
                    completed.has(currentModule.id)
                      ? 'text-green-700'
                      : 'text-green-600 hover:text-green-800'
                  }`}
                >
                  <svg
                    className="w-4 h-4 mr-1"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  {completed.has(currentModule.id)
                    ? language === 'fr'
                      ? 'Terminé'
                      : 'مكتمل'
                    : language === 'fr'
                    ? 'Marquer comme terminé'
                    : 'وضع علامة مكتمل'}
                </button>
              </div>

              {currentModule.videoUrl && (
                <div className="mb-6">
                  <a
                    href={currentModule.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:text-blue-800 font-medium"
                  >
                    {language === 'fr'
                      ? 'Voir la vidéo du module'
                      : 'مشاهدة فيديو الوحدة'}
                  </a>
                </div>
              )}

              {currentModule.pdfUrl && (
                <div className="mb-6">
                  <a
                    href={currentModule.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-red-600 hover:text-red-800 font-medium"
                  >
                    {language === 'fr'
                      ? 'Ouvrir le PDF du module'
                      : 'فتح ملف PDF للوحدة'}
                  </a>
                </div>
              )}

              {!currentModule.courseDocument && <div className="prose max-w-none">
                <p className="text-gray-700 leading-relaxed whitespace-pre-line">
                  {currentModule.content ||
                    (language === 'fr'
                      ? 'Aucun contenu disponible pour ce module.'
                      : 'لا يوجد محتوى متاح لهذه الوحدة.')}
                </p>
              </div>}

              {!!availableResources.length && (
                <section className="mt-6 border-t border-gray-200 pt-4" aria-labelledby="course-module-resources">
                  <h4 id="course-module-resources" className="font-semibold text-gray-900">{resourceLabels.heading}</h4>
                  <ul className="mt-2 space-y-2">
                    {availableResources.map(({ kind, title, to }) => (
                      <li key={kind}>
                        <NavLink to={to} className="inline-flex flex-wrap gap-2 font-medium text-blue-700 underline-offset-2 hover:underline">
                          <span>{resourceLabels[kind]}</span>
                          {getLocalizedText(title) && <span className="text-gray-700">{getLocalizedText(title)}</span>}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow-md p-6 text-center text-gray-500">
              {language === 'fr'
                ? 'Aucun module disponible pour ce cours.'
                : 'لا توجد وحدات متاحة لهذه الدورة.'}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow-md">
            <div className="p-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold">
                {language === 'fr' ? 'Plan du cours' : 'خطة الدورة'}
              </h3>
            </div>

            <div className="p-4">
              {modules.length > 0 ? (
                <div className="space-y-2">
                  {modules.map((module, index) => (
                    <button
                      key={module.id}
                      type="button"
                      onClick={() => handleModuleSelect(module.id)}
                      aria-current={selectedModule === index ? 'step' : undefined}
                      className={`w-full text-start p-3 rounded-lg transition-colors duration-200 ${
                        selectedModule === index
                          ? 'bg-blue-100 text-blue-800 border-s-4 border-blue-600'
                          : 'hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">
                            {module.title}
                          </div>
                          <div className="text-xs text-gray-600 mt-1 truncate">
                            {getModulePreview(module)}
                          </div>
                        </div>

                        {completed.has(module.id) && (
                          <svg
                            className="w-4 h-4 text-green-500 flex-shrink-0"
                            fill="currentColor"
                            viewBox="0 0 20 20"
                            aria-hidden="true"
                          >
                            <path
                              fillRule="evenodd"
                              d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                              clipRule="evenodd"
                            />
                          </svg>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-gray-500 text-center py-4">
                  {language === 'fr'
                    ? 'Aucun module disponible'
                    : 'لا توجد وحدات متاحة'}
                </p>
              )}
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-md p-4">
            <div className="space-y-3">
              <NavLink
                to="/courses"
                className="block w-full bg-gray-100 hover:bg-gray-200 text-gray-800 text-center py-2 px-4 rounded-lg transition-colors duration-200 font-medium"
              >
                {language === 'fr' ? 'Retour aux cours' : 'العودة إلى الدورات'}
              </NavLink>

              {course.resolvedPdfUrl && (
                <a
                  href={course.resolvedPdfUrl}
                  download
                  className="block w-full bg-blue-600 hover:bg-blue-700 text-white text-center py-2 px-4 rounded-lg transition-colors duration-200 font-medium"
                >
                  {language === 'fr' ? 'Télécharger le PDF' : 'تحميل PDF'}
                </a>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="block w-full bg-green-600 hover:bg-green-700 text-white text-center py-2 px-4 rounded-lg transition-colors duration-200 font-medium"
              >
                {language === 'fr' ? 'Imprimer' : 'طباعة'}
              </button>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="text-lg font-semibold mb-3">
              {language === 'fr' ? 'Informations' : 'معلومات'}
            </h3>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">
                  {language === 'fr' ? 'Modules :' : 'الوحدات:'}
                </span>
                <span className="font-medium">{modules.length}</span>
              </div>

              {course.category && (
                <div className="flex justify-between">
                  <span className="text-gray-600">
                    {language === 'fr' ? 'Catégorie :' : 'الفئة:'}
                  </span>
                  <span className="font-medium">
                    {getCategoryLabel(course.category)}
                  </span>
                </div>
              )}

              {course.createdAt && (
                <div className="flex justify-between">
                  <span className="text-gray-600">
                    {language === 'fr' ? 'Créé le :' : 'تم إنشاؤه في:'}
                  </span>
                  <span className="font-medium">
                    {formatDate(course.createdAt)}
                  </span>
                </div>
              )}

              {sourceReference && (
                <div>
                  <p className="text-gray-600">{isRTL ? 'المصدر' : 'Source'}</p>
                  <p className="break-words font-medium">{sourceReference}</p>
                </div>
              )}

              {verifiedOn && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-600">{isRTL ? 'تاريخ المراجعة' : 'Vérifié le'}</span>
                  <time className="font-medium" dateTime={course.verifiedOn}>{verifiedOn}</time>
                </div>
              )}

              {course.estimatedDuration && (
                <div className="flex justify-between">
                  <span className="text-gray-600">
                    {language === 'fr' ? 'Durée :' : 'المدة:'}
                  </span>
                  <span className="font-medium">
                    {course.estimatedDuration}
                  </span>
                </div>
              )}

              <div className="flex justify-between">
                <span className="text-gray-600">
                  {language === 'fr' ? 'Progression :' : 'التقدم:'}
                </span>
                <span className="font-medium">{progress}%</span>
              </div>
            </div>
          </div>

          {relatedCourses.length > 0 && (
            <div className="bg-white rounded-lg shadow-md">
              <div className="p-4 border-b border-gray-200">
                <h3 className="text-lg font-semibold">
                  {language === 'fr' ? 'Cours similaires' : 'دورات مماثلة'}
                </h3>
              </div>

              <div className="p-4">
                <div className="space-y-3">
                  {relatedCourses.map((relatedCourse) => (
                    <div
                      key={relatedCourse.id}
                      className="p-3 border border-gray-200 rounded-lg hover:border-blue-300 transition-colors duration-200"
                    >
                      <h4 className="font-medium text-sm mb-1">
                        {getLocalizedText(relatedCourse.title)}
                      </h4>

                      <p className="text-xs text-gray-600 mb-2 line-clamp-2">
                        {getLocalizedText(relatedCourse.description)}
                      </p>

                      <NavLink
                        to={`/courses/${relatedCourse.id}`}
                        className="text-blue-600 hover:text-blue-800 text-xs font-medium"
                      >
                        {language === 'fr'
                          ? 'Voir ce cours →'
                          : 'عرض هذه الدورة ←'}
                      </NavLink>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {modules.length > 0 && (
        <div className="mt-8 flex justify-between items-center">
          <button
            type="button"
            onClick={() => handleModuleSelect(modules[selectedModule - 1].id)}
            disabled={selectedModule === 0}
            className="flex items-center px-4 py-2 text-gray-600 hover:text-gray-800 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors duration-200"
          >
            {language === 'fr' ? 'Module précédent' : 'الوحدة السابقة'}
          </button>

          <div className="text-sm text-gray-600">
            {selectedModule + 1} {language === 'fr' ? 'sur' : 'من'}{' '}
            {modules.length}
          </div>

          <button
            type="button"
            onClick={() => handleModuleSelect(modules[selectedModule + 1].id)}
            disabled={selectedModule === modules.length - 1}
            className="flex items-center px-4 py-2 text-gray-600 hover:text-gray-800 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors duration-200"
          >
            {language === 'fr' ? 'Module suivant' : 'الوحدة التالية'}
          </button>
        </div>
      )}
    </div>
  );
};

export default CoursePlayer;
