export const localizedVideoText = (value, language, fallback = '') => {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return fallback;
  return [value[language], value.fr, value.ar].find(text => typeof text === 'string' && text.trim()) || fallback;
};

const youtubeHosts = ['youtu.be', 'www.youtu.be', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'];

const parseYouTubeUrl = (value) => {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return youtubeHosts.includes(url.hostname) ? url : null;
  } catch { return null; }
};

export const getYouTubeId = (value) => {
  if (typeof value !== 'string') return null;
  const source = value.trim();
  if (/^[\w-]{11}$/.test(source)) return source;
  const url = parseYouTubeUrl(source);
  if (!url) return null;

  const [, page, videoId] = url.pathname.split('/');
  let id;
  if (url.hostname.endsWith('youtu.be')) id = page;
  else if (page === 'watch') id = url.searchParams.get('v');
  else if (['embed', 'shorts', 'live', 'v'].includes(page)) id = videoId;
  return typeof id === 'string' && /^[\w-]{11}$/.test(id) ? id : null;
};

const firstNonEmptyText = (...values) => values.find(value => typeof value === 'string' && value.trim())?.trim() || '';

export const getVideoSource = (data) => {
  const url = firstNonEmptyText(data.videoUrl, data.youtubeLink, data.url);
  const storagePath = firstNonEmptyText(data.storagePath, data.filePath);
  const youtubeId = getYouTubeId(data.youtubeId) || getYouTubeId(url);
  const isYouTubeUrl = Boolean(parseYouTubeUrl(url));
  const hasHostedSource = Boolean(storagePath || (url && !isYouTubeUrl));
  const type = youtubeId || (!hasHostedSource && (isYouTubeUrl || data.type === 'youtube')) ? 'youtube' : 'uploaded';
  return { type, youtubeId, url, storagePath };
};

export const normalizeVideoCategory = (value) => {
  if (typeof value !== 'string' || !value.trim()) return 'other';
  const key = value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_]+/g, '-');
  return ({ 'medecine-generale': 'general-medicine', pharmacie: 'pharmacy', cardiologie: 'cardiology', 'sante-dentaire': 'dentaire', 'technologie-medicale': 'technology', autres: 'other' })[key] || key;
};

const categoryNames = {
  fr: { 'general-medicine': 'Médecine générale', cardiology: 'Cardiologie', pharmacy: 'Pharmacie', technology: 'Technologie médicale', dentaire: 'Santé dentaire', other: 'Autres' },
  ar: { 'general-medicine': 'الطب العام', cardiology: 'أمراض القلب', pharmacy: 'الصيدلة', technology: 'التكنولوجيا الطبية', dentaire: 'صحة الأسنان', other: 'أخرى' },
};

export const localizedVideoCategory = (key, language) => {
  const labels = categoryNames[language] || categoryNames.fr;
  return Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : key;
};

export const videoSearchText = value => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export const normalizeVideo = (id, data = {}) => {
  if (data.status === 'inactive') return null;
  const { type, youtubeId, url, storagePath } = getVideoSource(data);
  if (!youtubeId && !url && !storagePath) return null;
  // The player resolves protected media. Cards and sharing never expose its raw URL.
  return { id, title: data.title, description: data.description, category: normalizeVideoCategory(data.category), uploadedAt: data.uploadedAt || data.createdAt, semester: data.semester, duration: typeof data.duration === 'string' ? data.duration : '', youtubeId, type };
};
