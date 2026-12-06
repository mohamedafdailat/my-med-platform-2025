import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from '../firebase';
import { isAvailableModuleResource } from '../utils/courseModuleResources';

const validId = (id) => typeof id === 'string' && id.length > 0 && !id.includes('/') && id !== '.' && id !== '..';

export const readModuleResource = async (collection, id, ownerId) => {
  if (!validId(id)) return null;
  const snapshot = await getDocFromServer(doc(db, collection, id));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (!isAvailableModuleResource(data)) return null;
  if ((collection === 'quizzes' || collection === 'flashcards') && data.visibility !== 'shared') {
    if (collection !== 'flashcards' || !ownerId || data.ownerId !== ownerId || data.visibility !== 'private') return null;
  }
  return snapshot;
};

export const getModuleResources = async ({ videoId, quizId, qcmId, flashcardId }) => {
  const read = (collection, id) => readModuleResource(collection, id).catch(() => null);
  const [video, quiz, qcm, deck] = await Promise.all([
    read('videos', videoId), read('quizzes', quizId), read('qcms', qcmId), read('flashcards', flashcardId),
  ]);
  const videoPath = (resource) => `/videos/${encodeURIComponent(resource.id)}`;
  const qcmVideoId = qcm?.data().videoId;
  const qcmVideo = qcmVideoId && (video?.id === qcmVideoId ? video : await read('videos', qcmVideoId));
  return [
    video && { kind: 'video', title: video.data().title, to: videoPath(video) },
    quiz && { kind: 'quiz', title: quiz.data().title, to: `/quizzes/${encodeURIComponent(quiz.id)}` },
    qcm && qcmVideo && { kind: 'qcm', title: qcm.data().title, to: `${videoPath(qcmVideo)}?${new URLSearchParams({ qcm: qcm.id })}` },
    deck && { kind: 'flashcard', title: deck.data().title, to: `/flashcards?${new URLSearchParams({ deck: deck.id })}` },
  ].filter(Boolean);
};
