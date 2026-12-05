import { arrayUnion, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { getCourseModules, summarizeCourseProgress } from '../utils/courseProgress';

const courseProgressCollection = (uid) => collection(db, 'userProgress', uid, 'courses');

export const getCourseProgress = async (uid, courseId) => {
  const snapshot = await getDoc(doc(courseProgressCollection(uid), courseId));
  return snapshot.exists() ? snapshot.data() : null;
};

export const getResumableCourse = async (uid) => {
  const snapshot = await getDocs(query(courseProgressCollection(uid), orderBy('updatedAt', 'desc'), limit(20)));
  const loadCourse = async (record) => {
    let courseSnapshot;
    try {
      courseSnapshot = await getDoc(doc(db, 'courses', record.id));
    } catch (error) {
      // Courses can become inaccessible when their semester or publication changes.
      if (error.code === 'permission-denied') return null;
      throw error;
    }
    if (!courseSnapshot.exists()) return null;
    const course = courseSnapshot.data();
    if (course.status === 'inactive') return null;

    const { percent, resumeModule, finished } = summarizeCourseProgress(getCourseModules(course), record.data());
    if (!resumeModule || finished) return null;
    return { id: record.id, title: course.title, percent };
  };

  for (let offset = 0; offset < snapshot.docs.length; offset += 4) {
    const courses = await Promise.all(snapshot.docs.slice(offset, offset + 4).map(loadCourse));
    const resumable = courses.find(Boolean);
    if (resumable) return resumable;
  }
  return null;
};

export const saveCourseProgress = (uid, courseId, moduleId, { complete = false } = {}) =>
  setDoc(doc(courseProgressCollection(uid), courseId), {
    lastModuleId: moduleId,
    // An empty union initializes the list without replacing existing completions.
    completedModuleIds: complete ? arrayUnion(moduleId) : arrayUnion(),
    updatedAt: serverTimestamp(),
  }, { merge: true });
