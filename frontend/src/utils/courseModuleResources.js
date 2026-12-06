import { getCourseModules } from './courseProgress';

export const moduleResourceCollections = {
  videoId: 'videos',
  quizId: 'quizzes',
  qcmId: 'qcms',
  flashcardId: 'flashcards',
};

export const moduleResourceFields = Object.keys(moduleResourceCollections);

export const readModuleResourceIds = (module) => Object.fromEntries(moduleResourceFields.map(field => {
  const value = module?.[field];
  return [field, typeof value === 'string' && value.trim() && !value.includes('/') ? value : ''];
}));

export const isAvailableModuleResource = (resource) => Boolean(resource) &&
  (resource.status == null || ['active', 'published'].includes(resource.status)) &&
  (resource.editorialStatus === undefined || resource.editorialStatus === 'published');

export const resourceMatchesCourse = (field, resource, semester) => {
  if (!isAvailableModuleResource(resource)) return false;
  if (resource.semester !== 'all' && (!/^(?:[1-9]|1[0-2])$/.test(semester) || resource.semester !== semester)) return false;
  if (field === 'qcmId') return typeof resource.videoId === 'string' && resource.videoId.length > 0;
  if (field === 'quizId' || field === 'flashcardId') return resource.visibility === 'shared';
  return true;
};

const isModuleEntry = entry => typeof entry === 'string' || (entry && typeof entry === 'object' && !Array.isArray(entry));

export function updateModuleResources(course, moduleId, expected, selection) {
  const normalized = getCourseModules(course);
  const current = normalized.find(module => module.id === moduleId);
  const currentLinks = readModuleResourceIds(current);
  if (!current || moduleResourceFields.some(field => currentLinks[field] !== expected[field])) {
    throw new Error('Module resource links changed');
  }

  const source = Array.isArray(course.modules) ? course.modules : course.lessons;
  const entries = Array.isArray(source) ? source.filter(isModuleEntry) : [];
  const modules = entries.length ? entries.map((entry, index) => ({
    ...(typeof entry === 'string' ? { content: entry } : entry),
    id: normalized[index].id,
  })) : normalized.map(module => ({ ...module }));

  const target = modules.find(module => module.id === moduleId);
  moduleResourceFields.forEach(field => {
    if (selection[field]) target[field] = selection[field];
    else delete target[field];
  });
  return modules;
}
