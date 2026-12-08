import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Share2 } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { db } from '../firebase';
import {
  doc,
  getDoc,
  getDocFromServer,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { getVisibleDocuments } from '../services/contentService';
import { readModuleResource } from '../services/moduleResources';
import { isAvailableModuleResource } from '../utils/courseModuleResources';
import { getVideoSource, localizedVideoCategory, localizedVideoText, normalizeVideoCategory } from '../utils/videos';
import FlashcardGenerator from './FlashcardGenerator';
import QCMPlayer from './QCMPlayer.js';
import VideoPlayback from './VideoPlayback';

const getLocalizedText = (textObj, language) => {
  if (typeof textObj === 'string') return textObj;
  if (Array.isArray(textObj)) return textObj;
  return textObj?.[language] || textObj?.fr || '';
};

const normalizeLocalizedArray = (value, language) => {
  const localizedValue = getLocalizedText(value, language);

  if (Array.isArray(localizedValue)) return localizedValue;

  if (typeof localizedValue === 'string' && localizedValue.trim()) {
    return localizedValue
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
};

const VideoPlayer = () => {
  const { id } = useParams();
  const { language } = useLanguage();
  const { user } = useAuth();
  const { state } = useLocation();
  const librarySearch = state?.videoLibrarySearch;
  const libraryPath = {
    pathname: '/videos',
    search: typeof librarySearch === 'string' && librarySearch.startsWith('?') ? librarySearch : '',
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedQcmId = searchParams.get('qcm');

  const [video, setVideo] = useState(null);
  const [flashcards, setFlashcards] = useState([]);
  const [qcms, setQcms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [relatedError, setRelatedError] = useState(false);
  const requestVersion = useRef(0);

  const [shareStatus, setShareStatus] = useState('');
  const [activeTab, setActiveTab] = useState(focusedQcmId ? 'qcm' : 'overview');

  const [currentFlashcard, setCurrentFlashcard] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);

  const [selectedQCM, setSelectedQCM] = useState(null);
  const [showQCMPlayer, setShowQCMPlayer] = useState(false);

  const translations = useMemo(
    () => ({
      loading: { fr: 'Chargement...', ar: 'جاري التحميل...' },
      videoNotFound: { fr: 'Vidéo introuvable', ar: 'فيديو غير موجود' },
      loadingError: {
        fr: 'Erreur lors du chargement de la vidéo',
        ar: 'خطأ أثناء تحميل الفيديو',
      },
      backToLibrary: {
        fr: 'Retour à la bibliothèque',
        ar: 'العودة إلى المكتبة',
      },
      retry: { fr: 'Réessayer', ar: 'إعادة المحاولة' },
      overview: { fr: 'Aperçu', ar: 'نظرة عامة' },
      flashcards: { fr: 'Cartes Flash', ar: 'البطاقات التعليمية' },
      summary: { fr: 'Résumé', ar: 'الملخص' },
      qcm: { fr: 'QCM', ar: 'اختبار' },
      description: { fr: 'Description', ar: 'الوصف' },
      videoInfo: { fr: 'Informations vidéo', ar: 'معلومات الفيديو' },
      noDescription: {
        fr: 'Aucune description disponible',
        ar: 'لا يوجد وصف متاح',
      },
      noSummary: {
        fr: 'Aucun résumé disponible',
        ar: 'لا يوجد ملخص متاح',
      },
      noFlashcards: {
        fr: 'Aucune carte flash disponible pour cette vidéo',
        ar: 'لا توجد بطاقات تعليمية لهذا الفيديو',
      },
      noQCMs: {
        fr: 'Aucun QCM disponible pour cette vidéo',
        ar: 'لا يوجد اختبار لهذا الفيديو',
      },
      showAnswer: { fr: 'Voir la réponse', ar: 'إظهار الإجابة' },
      hideAnswer: { fr: 'Masquer la réponse', ar: 'إخفاء الإجابة' },
      nextCard: { fr: 'Suivant', ar: 'التالي' },
      prevCard: { fr: 'Précédent', ar: 'السابق' },
      cardOf: { fr: 'de', ar: 'من' },
      duration: { fr: 'Durée', ar: 'المدة' },
      category: { fr: 'Catégorie', ar: 'الفئة' },
      uploadedAt: { fr: 'Ajouté le', ar: 'تاريخ الإضافة' },
      share: { fr: 'Partager', ar: 'مشاركة' },
      copied: { fr: 'Lien copié.', ar: 'تم نسخ الرابط.' },
      shareUnavailable: { fr: 'Le partage est indisponible dans ce navigateur.', ar: 'المشاركة غير متاحة في هذا المتصفح.' },
      keyPoints: { fr: 'Points clés', ar: 'النقاط الرئيسية' },
      objectives: {
        fr: "Objectifs d'apprentissage",
        ar: 'أهداف التعلم',
      },
      startQCM: { fr: 'Commencer le QCM', ar: 'بدء الاختبار' },
      questionsCount: { fr: 'questions', ar: 'أسئلة' },
      timeLimit: { fr: 'Temps limite', ar: 'الوقت المحدد' },
      minutes: { fr: 'minutes', ar: 'دقائق' },
      passingScore: { fr: 'Score requis', ar: 'النقاط المطلوبة' },
      attempts: { fr: 'Tentatives', ar: 'المحاولات' },
      difficulty: { fr: 'Difficulté', ar: 'الصعوبة' },
      easy: { fr: 'Facile', ar: 'سهل' },
      medium: { fr: 'Moyen', ar: 'متوسط' },
      hard: { fr: 'Difficile', ar: 'صعب' },
      generateFlashcards: {
        fr: 'Générer des flashcards depuis un PDF',
        ar: 'إنشاء بطاقات تعليمية من PDF',
      },
      question: { fr: 'Question', ar: 'سؤال' },
      answer: { fr: 'Réponse', ar: 'إجابة' },
      youtube: { fr: 'YouTube', ar: 'يوتيوب' },
      uploadedVideo: { fr: 'Vidéo de cours', ar: 'فيديو تعليمي' },
      noTitle: { fr: 'Vidéo sans titre', ar: 'فيديو بدون عنوان' },
      studyResources: { fr: 'Ressources de révision', ar: 'موارد المراجعة' },
      qcmPreview: { fr: 'Aperçu des questions :', ar: 'لمحة عن الأسئلة:' },
      otherQuestions: { fr: 'autres questions', ar: 'أسئلة أخرى' },
      comingFlashcards: {
        fr: 'Les cartes flash seront bientôt disponibles pour cette vidéo.',
        ar: 'ستتوفر البطاقات التعليمية قريباً لهذا الفيديو.',
      },
      comingQCMs: {
        fr: 'Les QCM seront bientôt disponibles pour cette vidéo.',
        ar: 'ستتوفر الاختبارات قريباً لهذا الفيديو.',
      },
    }),
    []
  );

  const t = useCallback(
    (key) => getLocalizedText(translations[key], language) || key,
    [language, translations]
  );

  const formatDate = useCallback(
    (timestamp) => {
      if (!timestamp) return '';

      let date;

      if (timestamp?.toDate) {
        date = timestamp.toDate();
      } else if (timestamp?.seconds) {
        date = new Date(timestamp.seconds * 1000);
      } else {
        date = new Date(timestamp);
      }

      if (Number.isNaN(date.getTime())) return '';

      return date.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'ar-MA', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    },
    [language]
  );

  const fetchVideoData = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!id) {
      setError(t('videoNotFound'));
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setShareStatus('');
    setRelatedError(false);
    setVideo(null);
    setFlashcards([]);
    setQcms([]);

    try {
      const videoDoc = doc(db, 'videos', id);
      const docSnap = await (focusedQcmId ? getDocFromServer(videoDoc) : getDoc(videoDoc));
      if (version !== requestVersion.current) return;

      if (!docSnap.exists()) {
        setError(t('videoNotFound'));
        return;
      }

      const data = docSnap.data();
      if (data.status === 'inactive' || (focusedQcmId && !isAvailableModuleResource(data))) {
        setError(t('videoNotFound'));
        return;
      }

      const videoData = {
        id: docSnap.id,
        title: data.title,
        description: data.description || { fr: '', ar: '' },
        summary: data.summary || { fr: '', ar: '' },
        keyPoints: data.keyPoints || { fr: [], ar: [] },
        objectives: data.objectives || { fr: [], ar: [] },
        source: getVideoSource(data),
        fileType: typeof data.fileType === 'string' ? data.fileType : '',
        uploadedAt: data.uploadedAt || data.createdAt || null,
        category: data.category || 'other',
        duration: data.duration || '',
      };

      setVideo(videoData);
      setLoading(false);

      // A missing optional resource or index must not prevent video playback.
      const related = await Promise.allSettled([
        focusedQcmId ? Promise.resolve([]) : getVisibleDocuments('flashcards', user),
        focusedQcmId ? readModuleResource('qcms', focusedQcmId).then((document) => document ? [document] : []) : getVisibleDocuments('qcms', user),
      ]);
      if (version !== requestVersion.current) return;
      setRelatedError(related.some(result => result.status === 'rejected'));
      const documents = related[0].status === 'fulfilled' ? related[0].value : [];
      const flashcardsData = documents.filter(d => d.data().videoId === id)
        .flatMap((flashcardDoc) => {
          const data = flashcardDoc.data();
          const cards = data.cards || data.flashcards;
          return (Array.isArray(cards) ? cards : [data]).filter(card => card && typeof card === 'object').map((flashcard, index) => ({
            id: `${flashcardDoc.id}-${index}`,
            question:
              flashcard.question ||
              flashcard.front ||
              { fr: '', ar: '' },
            answer:
              flashcard.answer ||
              flashcard.back ||
              { fr: '', ar: '' },
            difficulty: flashcard.difficulty || 'medium',
            category: flashcard.category || videoData.category,
          }));
        })
        .filter((card) => getLocalizedText(card.question, language));

      setFlashcards(flashcardsData);
      setCurrentFlashcard(0);
      setShowAnswer(false);

      const qcmDocuments = related[1].status === 'fulfilled' ? related[1].value : [];
      const qcmsData = qcmDocuments.filter(document => document.data().videoId === id && document.data().status !== 'inactive').map((qcmDoc) => {
        const qcm = qcmDoc.data();

        return {
          ...qcm,
          id: qcmDoc.id,
          questions: Array.isArray(qcm.questions) ? qcm.questions : [],
          timeLimit: qcm.timeLimit || 10,
          passingScore: qcm.passingScore || 70,
          attempts: qcm.attempts || 0,
        };
      });

      setQcms(qcmsData);
    } catch {
      if (version === requestVersion.current) setError(t('loadingError'));
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [id, t, language, user, focusedQcmId]);

  const cancelVideoRequest = useCallback(() => { ++requestVersion.current; }, []);

  useEffect(() => {
    fetchVideoData();
    return cancelVideoRequest;
  }, [fetchVideoData, cancelVideoRequest]);

  useEffect(() => {
    setSelectedQCM(null);
    setShowQCMPlayer(false);
    if (focusedQcmId) setActiveTab('qcm');
  }, [id, focusedQcmId, user?.uid]);

  const handleShare = useCallback(async () => {
    if (!video) return;

    setShareStatus('');
    try {
      const shareUrl = `${window.location.origin}/videos/${encodeURIComponent(id)}`;

      const shareTitle = localizedVideoText(video.title, language, t('noTitle'));
      const shareDescription = localizedVideoText(video.description, language);

      if (navigator.share) {
        await navigator.share({
          title: shareTitle,
          text: shareDescription,
          url: shareUrl,
        });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setShareStatus('copied');
      } else {
        setShareStatus('shareUnavailable');
      }
    } catch (shareError) {
      if (shareError.name !== 'AbortError') setShareStatus('shareUnavailable');
    }
  }, [video, language, id, t]);

  const nextFlashcard = useCallback(() => {
    if (flashcards.length === 0) return;

    setCurrentFlashcard((prev) => (prev + 1) % flashcards.length);
    setShowAnswer(false);
  }, [flashcards.length]);

  const prevFlashcard = useCallback(() => {
    if (flashcards.length === 0) return;

    setCurrentFlashcard(
      (prev) => (prev - 1 + flashcards.length) % flashcards.length
    );
    setShowAnswer(false);
  }, [flashcards.length]);

  const handleNewFlashcards = useCallback(
    async (newDeckOrCards) => {
      const sourceCards = Array.isArray(newDeckOrCards)
        ? newDeckOrCards
        : newDeckOrCards?.cards || newDeckOrCards?.flashcards || [];

      if (!Array.isArray(sourceCards) || sourceCards.length === 0) {
        setShowGenerator(false);
        return;
      }

      const flashcardsWithVideoId = sourceCards.map((card, index) => ({
        ...card,
        videoId: id,
        id: `${id}-flashcard-${Date.now()}-${index}`,
        question: card.question || card.front || { fr: '', ar: '' },
        answer: card.answer || card.back || { fr: '', ar: '' },
        difficulty: card.difficulty || 'medium',
        category: card.category || video?.category || 'other',
      }));

      // The generator has already persisted this private deck and its videoId.
      setFlashcards((prev) => [...prev, ...flashcardsWithVideoId]);
      setShowGenerator(false);
    },
    [id, video]
  );

  const handleStartQCM = useCallback((qcm) => {
    setSelectedQCM(qcm);
    setShowQCMPlayer(true);
  }, []);

  const handleQCMComplete = useCallback((results) => {
    console.log('QCM terminé:', results);
  }, []);

  const handleCloseQCM = useCallback(() => {
    setSelectedQCM(null);
    setShowQCMPlayer(false);
  }, []);

  const getDifficultyColor = useCallback((difficulty) => {
    switch (difficulty) {
      case 'easy':
        return 'bg-green-100 text-green-800';
      case 'medium':
        return 'bg-yellow-100 text-yellow-800';
      case 'hard':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  }, []);

  const OverviewTab = () => {
    const objectives = normalizeLocalizedArray(video.objectives, language);
    const keyPoints = normalizeLocalizedArray(video.keyPoints, language);

    return (
      <div className="space-y-6">
        <div className="bg-white rounded-xl shadow-lg p-6">
          <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
            <svg
              className="w-5 h-5 mr-2 text-blue-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            {t('description')}
          </h3>

          <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">
            {getLocalizedText(video.description, language) || t('noDescription')}
          </p>
        </div>

        {objectives.length > 0 && (
          <div className="bg-white rounded-xl shadow-lg p-6">
            <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
              <svg
                className="w-5 h-5 mr-2 text-green-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              {t('objectives')}
            </h3>

            <ul className="space-y-2">
              {objectives.map((objective, index) => (
                <li key={`${objective}-${index}`} className="flex items-start">
                  <span className="text-green-500 mr-2 mt-1">✓</span>
                  <span className="text-gray-700">{objective}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {keyPoints.length > 0 && (
          <div className="bg-white rounded-xl shadow-lg p-6">
            <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
              <svg
                className="w-5 h-5 mr-2 text-yellow-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"
                />
              </svg>
              {t('keyPoints')}
            </h3>

            <ul className="space-y-2">
              {keyPoints.map((point, index) => (
                <li key={`${point}-${index}`} className="flex items-start">
                  <span className="text-yellow-500 mr-2 mt-1">★</span>
                  <span className="text-gray-700">{point}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="bg-white rounded-xl shadow-lg p-6">
          <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
            <svg
              className="w-5 h-5 mr-2 text-gray-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            {t('videoInfo')}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {video.category && (
              <div className="flex justify-between items-center py-2 border-b border-gray-100">
                <span className="text-sm font-medium text-gray-600">
                  {t('category')}:
                </span>
                <span className="text-sm text-gray-800 bg-blue-100 px-2 py-1 rounded">
                  {localizedVideoCategory(normalizeVideoCategory(video.category), language)}
                </span>
              </div>
            )}

            {video.duration && (
              <div className="flex justify-between items-center py-2 border-b border-gray-100">
                <span className="text-sm font-medium text-gray-600">
                  {t('duration')}:
                </span>
                <bdi className="text-sm text-gray-800">{video.duration}</bdi>
              </div>
            )}

            {video.uploadedAt && (
              <div className="flex justify-between items-center py-2 border-b border-gray-100">
                <span className="text-sm font-medium text-gray-600">
                  {t('uploadedAt')}:
                </span>
                <span className="text-sm text-gray-800">
                  {formatDate(video.uploadedAt)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const FlashcardsTab = () => {
    if (flashcards.length === 0 && !showGenerator) {
      return (
        <div className="bg-white rounded-xl shadow-lg p-8 text-center">
          <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg
              className="w-10 h-10 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
              />
            </svg>
          </div>

          <h3 className="text-xl font-semibold text-gray-800 mb-2">
            {t('noFlashcards')}
          </h3>

          <p className="text-gray-600 mb-6">{t('comingFlashcards')}</p>

          <button
            type="button"
            onClick={() => setShowGenerator(true)}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t('generateFlashcards')}
          </button>
        </div>
      );
    }

    const currentCard = flashcards[currentFlashcard];

    return (
      <div className="space-y-6">
        {showGenerator && video && (
          <div className="bg-white rounded-xl shadow-lg p-6">
            <div className="flex items-center mb-6">
              <button
                type="button"
                onClick={() => setShowGenerator(false)}
                className="mr-4 p-2 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
              >
                ←
              </button>

              <h2 className="text-2xl font-bold text-gray-800">
                {t('generateFlashcards')}
              </h2>
            </div>

            <FlashcardGenerator
              onClose={() => setShowGenerator(false)}
              onDeckSaved={handleNewFlashcards}
              initialCategory={video.category}
              videoId={id}
            />
          </div>
        )}

        {!showGenerator && currentCard && (
          <>
            <div className="text-center">
              <span className="inline-block bg-blue-100 text-blue-800 px-4 py-2 rounded-full text-sm font-medium">
                {currentFlashcard + 1} {t('cardOf')} {flashcards.length}
              </span>
            </div>

            <div className="bg-white rounded-xl shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
                <h3 className="text-xl font-semibold mb-2">{t('question')}</h3>
                <p className="text-lg leading-relaxed">
                  {getLocalizedText(currentCard.question, language)}
                </p>
              </div>

              <div className="p-6">
                {showAnswer ? (
                  <div className="space-y-4">
                    <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                      <h4 className="text-lg font-semibold text-green-800 mb-2">
                        {t('answer')}
                      </h4>

                      <p className="text-green-700 leading-relaxed">
                        {getLocalizedText(currentCard.answer, language)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAnswer(false)}
                      className="w-full py-3 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
                    >
                      {t('hideAnswer')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAnswer(true)}
                    className="w-full py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    {t('showAnswer')}
                  </button>
                )}
              </div>
            </div>

            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={prevFlashcard}
                disabled={flashcards.length <= 1}
                className="flex items-center px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                ← {t('prevCard')}
              </button>

              <button
                type="button"
                onClick={nextFlashcard}
                disabled={flashcards.length <= 1}
                className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('nextCard')} →
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const QCMTab = () => {
    if (qcms.length === 0) {
      return (
        <div className="bg-white rounded-xl shadow-lg p-8 text-center">
          <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg
              className="w-10 h-10 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          </div>

          <h3 className="text-xl font-semibold text-gray-800 mb-2">
            {t('noQCMs')}
          </h3>

          <p className="text-gray-600">{t('comingQCMs')}</p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {qcms.map((qcmItem) => {
          const questions = Array.isArray(qcmItem.questions)
            ? qcmItem.questions
            : [];

          return (
            <div key={qcmItem.id} className="bg-white rounded-xl shadow-lg p-6">
              <div className="flex flex-col lg:flex-row lg:justify-between lg:items-start gap-6 mb-4">
                <div className="flex-1">
                  <h3 className="text-xl font-semibold text-gray-800 mb-2">
                    {getLocalizedText(qcmItem.title, language) ||
                      `QCM ${qcmItem.id}`}
                  </h3>

                  {qcmItem.description && (
                    <p className="text-gray-600 mb-3">
                      {getLocalizedText(qcmItem.description, language)}
                    </p>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div className="text-gray-600">
                      {questions.length} {t('questionsCount')}
                    </div>

                    <div className="text-gray-600">
                      {qcmItem.timeLimit || 10} {t('minutes')}
                    </div>

                    <div className="text-gray-600">
                      {qcmItem.passingScore || 70}% {t('passingScore')}
                    </div>

                    <div className="text-gray-600">
                      {qcmItem.attempts || 0} {t('attempts')}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleStartQCM(qcmItem)}
                  disabled={questions.length === 0}
                  className="flex items-center justify-center px-6 py-3 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-lg hover:from-green-700 hover:to-emerald-700 transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('startQCM')}
                </button>
              </div>

              {questions.length > 0 && (
                <div className="border-t pt-4">
                  <h4 className="text-sm font-medium text-gray-700 mb-3">
                    {t('qcmPreview')}
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {questions.slice(0, 6).map((question, qIndex) => (
                      <div key={`${qcmItem.id}-${qIndex}`} className="bg-gray-50 rounded-lg p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-gray-500">
                            Q{qIndex + 1}
                          </span>

                          <span
                            className={`text-xs px-2 py-1 rounded-full ${getDifficultyColor(
                              question.difficulty
                            )}`}
                          >
                            {t(question.difficulty || 'medium')}
                          </span>
                        </div>

                        <p className="text-sm text-gray-700 line-clamp-2">
                          {getLocalizedText(question.question, language)}
                        </p>
                      </div>
                    ))}

                    {questions.length > 6 && (
                      <div className="bg-gray-50 rounded-lg p-3 flex items-center justify-center">
                        <span className="text-sm text-gray-500">
                          +{questions.length - 6} {t('otherQuestions')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const SummaryTab = () => (
    <div className="bg-white rounded-xl shadow-lg p-6">
      <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
        <svg
          className="w-5 h-5 mr-2 text-purple-600"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
        {t('summary')}
      </h3>

      <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">
        {getLocalizedText(video.summary, language) || t('noSummary')}
      </p>
    </div>
  );

  if (loading) {
    return (
      <div className="video-page" dir={language === 'ar' ? 'rtl' : 'ltr'}>
        <div className="vp-container">
          <div className="vp-playback-error" role="status">{t('loading')}</div>
        </div>
      </div>
    );
  }

  if (error || !video) {
    return (
      <div className="video-page" dir={language === 'ar' ? 'rtl' : 'ltr'}>
        <div className="vp-container">
          <Link to={libraryPath} className="vp-back">
            <ArrowLeft size={17} aria-hidden="true" />{t('backToLibrary')}
          </Link>
          <div className="vp-playback vp-playback-error">
            <div role="alert"><h1>{error || t('videoNotFound')}</h1></div>
            <button type="button" className="vp-action" onClick={fetchVideoData}>{t('retry')}</button>
          </div>
        </div>
      </div>
    );
  }

  const tabs = [
    {
      id: 'overview',
      name: t('overview'),
      count: null,
    },
    {
      id: 'flashcards',
      name: `${t('flashcards')} (${flashcards.length})`,
      count: flashcards.length,
    },
    {
      id: 'qcm',
      name: `${t('qcm')} (${qcms.length})`,
      count: qcms.length,
    },
    {
      id: 'summary',
      name: t('summary'),
      count: null,
    },
  ];

  const title = localizedVideoText(video.title, language, t('noTitle'));

  return (
    <div className="video-page" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <div className="vp-container">
        <Link to={libraryPath} className="vp-back">
          <ArrowLeft size={17} aria-hidden="true" />{t('backToLibrary')}
        </Link>
        <header className="vp-header">
          <div className="vp-header-main">
            <h1>{title}</h1>
            <p>{t(video.source.type === 'youtube' ? 'youtube' : 'uploadedVideo')}</p>
          </div>
          <div>
            <button type="button" onClick={handleShare} className="vp-action">
              <Share2 size={17} aria-hidden="true" />{t('share')}
            </button>
            {shareStatus && <p className="vp-share-status" role="status">{t(shareStatus)}</p>}
          </div>
        </header>

        <VideoPlayback key={video.id} video={video} title={title} language={language} />

        <div className="bg-white rounded-xl shadow-lg">
          {relatedError && <p role="status" className="p-4 text-sm text-amber-800 bg-amber-50">{language === 'ar' ? 'بعض الموارد الإضافية غير متاحة مؤقتاً.' : 'Certaines ressources complémentaires sont momentanément indisponibles.'}</p>}
          <div className="border-b border-gray-200">
            <nav className="vp-resources-nav" aria-label={t('studyResources')}>
              {tabs.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (focusedQcmId && tab.id !== 'qcm') {
                      const remaining = new URLSearchParams(searchParams);
                      remaining.delete('qcm');
                      setSearchParams(remaining, { replace: true });
                    }
                  }}
                  aria-pressed={activeTab === tab.id}
                  className={`${
                    activeTab === tab.id
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  } border-b-2 font-medium text-sm`}
                >
                  {tab.name}
                </button>
              ))}
            </nav>
          </div>

          <div className="p-6">
            {activeTab === 'overview' && <OverviewTab />}
            {activeTab === 'flashcards' && <FlashcardsTab />}
            {activeTab === 'qcm' && <QCMTab />}
            {activeTab === 'summary' && <SummaryTab />}
          </div>
        </div>
      </div>

      {showQCMPlayer && selectedQCM && (
        <QCMPlayer
          qcm={selectedQCM}
          onClose={handleCloseQCM}
          onComplete={handleQCMComplete}
        />
      )}
    </div>
  );
};

export default VideoPlayer;
