import express from 'express';
import { canReadCourse, getContentAccess, hasCatalogueAccess } from './contentAccess.js';

const localized = (value, language) => typeof value === 'string' ? value : value?.[language] || value?.fr || value?.ar || '';

export const createCourseCatalogueRouter = ({ auth, db, authenticate }) => {
  const router = express.Router();
  router.get('/', authenticate, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { limit, cursor, category = '', search = '', language = 'fr' } = req.query;
    const paginated = limit !== undefined;
    if ((paginated && (typeof limit !== 'string' || !/^[1-9]\d?$/.test(limit) || Number(limit) > 50)) ||
        (cursor !== undefined && (!paginated || typeof cursor !== 'string' || !cursor || cursor.length > 1500 || cursor.includes('/'))) ||
        typeof category !== 'string' || category.length > 100 || typeof search !== 'string' || search.length > 150 ||
        !['fr', 'ar'].includes(language)) {
      return res.status(400).json({ error: 'Page de cours invalide.' });
    }

    try {
      const access = await getContentAccess({ auth, db, uid: req.user.uid });
      if (!hasCatalogueAccess(access)) return res.status(403).json({ error: 'Abonnement actif requis.' });
      let catalogue = db.collection('courses');
      if (!access.administrator && !access.unlimitedAccess) {
        catalogue = catalogue.where('semester', 'in', access.semester ? [access.semester, 'all'] : ['all']);
      }

      const needle = search.trim().toLowerCase();
      const toVisibleCourses = (snapshot) => snapshot.docs
        .map((document) => ({ ...document.data(), id: document.id }))
        .filter((course) => canReadCourse(course, access) && (!category || course.category === category) &&
          (!needle || [localized(course.title, language), localized(course.description, language), course.category]
            .some((value) => typeof value === 'string' && value.toLowerCase().includes(needle))));
      if (!paginated) return res.json(toVisibleCourses(await catalogue.get()));

      const pageSize = Number(limit);
      const batchSize = 50;
      const ordered = catalogue.orderBy('__name__');
      const courses = [];
      let after = cursor;
      let hasMore = false;
      for (let scanned = 0; scanned < 4 && courses.length <= pageSize; scanned++) {
        const batch = await (after ? ordered.startAfter(after) : ordered).limit(batchSize).get();
        courses.push(...toVisibleCourses(batch));
        hasMore = batch.size === batchSize;
        if (!hasMore) break;
        after = batch.docs.at(-1).id;
      }
      const page = courses.slice(0, pageSize);
      const nextCursor = courses.length > pageSize ? page.at(-1).id : hasMore ? after : null;
      return res.json({ courses: page, nextCursor });
    } catch (error) {
      if (error.status === 403) return res.status(403).json({ error: 'Accès à ce contenu interdit.' });
      console.error('Erreur lors de la récupération des cours:', error.code || error.name);
      return res.status(500).json({ error: 'Impossible de charger les cours.' });
    }
  });
  return router;
};
