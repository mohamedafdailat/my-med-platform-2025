import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react';
import { resolveMediaUrl } from '../services/mediaService';
import { loadYouTubePlayer } from '../services/youtubePlayerApi';
import '../styles/video-player.css';

const copy = {
  fr: {
    player: 'Lecteur vidéo',
    loading: 'Chargement du lecteur…',
    retry: 'Réessayer',
    openYouTube: 'Ouvrir sur YouTube',
    unavailable: ['Vidéo indisponible', 'Cette fiche ne contient pas encore de lien vidéo.'],
    invalidYouTube: ['Lien YouTube invalide', 'Le lien associé à cette vidéo doit être corrigé.'],
    youtubeConfiguration: ['Le lecteur YouTube n’a pas pu démarrer', 'YouTube n’a pas pu identifier cette page. Vous pouvez regarder la vidéo directement sur YouTube.'],
    youtubeRestricted: ['Lecture intégrée désactivée', 'Le propriétaire de la vidéo a désactivé la lecture intégrée.'],
    youtubeUnavailable: ['Vidéo indisponible sur YouTube', 'La vidéo a été supprimée ou son accès est privé.'],
    youtubePlayback: ['Lecture YouTube interrompue', 'Réessayez ou ouvrez la vidéo directement sur YouTube.'],
    mediaUnavailable: ['Impossible de charger la vidéo', 'Vérifiez votre connexion, puis réessayez.'],
    mediaPlayback: ['Impossible de lire la vidéo', 'Le fichier est momentanément inaccessible ou son format est incompatible avec votre navigateur.'],
  },
  ar: {
    player: 'مشغّل الفيديو',
    loading: 'جارٍ تحميل المشغّل…',
    retry: 'إعادة المحاولة',
    openYouTube: 'فتح الفيديو على يوتيوب',
    unavailable: ['الفيديو غير متاح', 'لا يوجد رابط فيديو مرتبط بهذه الصفحة بعد.'],
    invalidYouTube: ['رابط يوتيوب غير صالح', 'يجب تصحيح الرابط المرتبط بهذا الفيديو.'],
    youtubeConfiguration: ['تعذّر بدء تشغيل يوتيوب', 'لم يتمكن يوتيوب من التعرّف على هذه الصفحة. يمكنك مشاهدة الفيديو مباشرةً على يوتيوب.'],
    youtubeRestricted: ['التشغيل المضمّن معطّل', 'أوقف مالك الفيديو إمكانية تشغيله داخل صفحات أخرى.'],
    youtubeUnavailable: ['الفيديو غير متاح على يوتيوب', 'تم حذف الفيديو أو جعله خاصًا.'],
    youtubePlayback: ['تعذّر تشغيل فيديو يوتيوب', 'أعد المحاولة أو افتح الفيديو مباشرةً على يوتيوب.'],
    mediaUnavailable: ['تعذّر تحميل الفيديو', 'تحقّق من اتصالك بالإنترنت ثم أعد المحاولة.'],
    mediaPlayback: ['تعذّر تشغيل الفيديو', 'الملف غير متاح مؤقتًا أو تنسيقه غير متوافق مع متصفحك.'],
  },
};

const youtubeErrors = {
  2: 'invalidYouTube',
  100: 'youtubeUnavailable',
  101: 'youtubeRestricted',
  150: 'youtubeRestricted',
  153: 'youtubeConfiguration',
};

const LoadingPlayer = ({ label }) => (
  <div className="vp-playback-loading" role="status">
    <LoaderCircle size={23} aria-hidden="true" />
    <span>{label}</span>
  </div>
);

const YouTubeFrame = ({ youtubeId, title, language, onError, loadingLabel }) => {
  const hostRef = useRef(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    const host = hostRef.current;
    let active = true;
    let player;

    loadYouTubePlayer().then((Player) => {
      if (!active) return;

      const url = new URL(`https://www.youtube-nocookie.com/embed/${youtubeId}`);
      url.search = new URLSearchParams({
        rel: '0',
        playsinline: '1',
        hl: language,
        ...(Player && { enablejsapi: '1', origin: window.location.origin }),
      }).toString();

      const frame = document.createElement('iframe');
      frame.title = title;
      // Helmet suppresses referrers by default. YouTube needs the app origin to initialize.
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      frame.src = url.href;
      host.replaceChildren(frame);

      if (Player) {
        player = new Player(frame, {
          events: {
            onError: ({ data }) => {
              if (active) onError(youtubeErrors[data] || 'youtubePlayback');
            },
          },
        });
      }
      setStarting(false);
    }).catch(() => {
      if (active) onError('youtubePlayback');
    });

    return () => {
      active = false;
      player?.destroy();
      host.replaceChildren();
    };
  }, [youtubeId, title, language, onError]);

  return (
    <div className="vp-stage vp-stage-youtube">
      <div className="vp-frame-host" ref={hostRef} />
      {starting && <LoadingPlayer label={loadingLabel} />}
    </div>
  );
};

const VideoPlayback = ({ video, title, language }) => {
  const t = copy[language] || copy.fr;
  const { type, youtubeId, url, storagePath } = video.source;
  const [mediaUrl, setMediaUrl] = useState('');
  const [playbackError, setPlaybackError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const playbackPosition = useRef(0);
  const canLoadMedia = type === 'uploaded' && Boolean(url || storagePath);
  const missingSourceError = type === 'youtube' ? 'invalidYouTube' : 'unavailable';
  const error = playbackError || (!youtubeId && !canLoadMedia ? missingSourceError : null);

  useEffect(() => {
    if (!canLoadMedia) return;
    let active = true;

    resolveMediaUrl('videos', video.id, url, storagePath).then((resolved) => {
      if (!active) return;
      if (typeof resolved === 'string' && resolved.trim()) setMediaUrl(resolved);
      else setPlaybackError('mediaUnavailable');
    }).catch(() => {
      if (active) setPlaybackError('mediaUnavailable');
    });

    return () => { active = false; };
  }, [video.id, url, storagePath, canLoadMedia, attempt]);

  const retry = () => {
    setMediaUrl('');
    setPlaybackError(null);
    setAttempt(previous => previous + 1);
  };
  const handleMediaError = () => setPlaybackError('mediaPlayback');
  const canRetry = ['youtubeConfiguration', 'youtubePlayback', 'mediaUnavailable', 'mediaPlayback'].includes(error);

  return (
    <section className="vp-playback" aria-label={t.player}>
      {error ? (
        <div className="vp-playback-error">
          <div role="alert">
            <AlertCircle size={26} aria-hidden="true" />
            <h2>{t[error][0]}</h2>
            <p>{t[error][1]}</p>
          </div>
          {canRetry && <button type="button" className="vp-action" onClick={retry}><RefreshCw size={17} aria-hidden="true" />{t.retry}</button>}
        </div>
      ) : youtubeId ? (
        <YouTubeFrame youtubeId={youtubeId} title={title} language={language} onError={setPlaybackError} loadingLabel={t.loading} />
      ) : (
        <div className="vp-stage">
          {mediaUrl ? (
            <video
              controls
              playsInline
              preload="metadata"
              onError={handleMediaError}
              onTimeUpdate={({ currentTarget }) => { playbackPosition.current = currentTarget.currentTime; }}
              onLoadedMetadata={({ currentTarget }) => {
                if (playbackPosition.current > 0) currentTarget.currentTime = playbackPosition.current;
              }}
            >
              <source src={mediaUrl} type={video.fileType?.startsWith('video/') ? video.fileType : undefined} onError={handleMediaError} />
              {t.mediaPlayback[0]}
            </video>
          ) : <LoadingPlayer label={t.loading} />}
        </div>
      )}
      {youtubeId && (
        <div className="vp-playback-footer">
          <a className="vp-action" href={`https://www.youtube.com/watch?v=${youtubeId}`} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={17} aria-hidden="true" />
            {t.openYouTube}
          </a>
        </div>
      )}
    </section>
  );
};

export default VideoPlayback;
