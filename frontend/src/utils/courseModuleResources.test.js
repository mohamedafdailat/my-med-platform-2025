import { getCourseModules } from './courseProgress';
import { readModuleResourceIds, resourceMatchesCourse, updateModuleResources } from './courseModuleResources';

test('adding resources preserves the identity and content of legacy modules', () => {
  const course = { lessons: ['Premier module', { id: 'existing', content: 'Deuxième module', videoId: 'original' }] };
  const original = getCourseModules(course);
  const modules = updateModuleResources(course, original[0].id, readModuleResourceIds(original[0]), { qcmId: 'revision' });

  expect(getCourseModules({ modules }).map(module => module.id)).toEqual(original.map(module => module.id));
  expect(modules).toMatchObject([
    { content: 'Premier module', qcmId: 'revision' },
    { id: 'existing', content: 'Deuxième module', videoId: 'original' },
  ]);
  expect(() => updateModuleResources({ modules }, original[0].id, readModuleResourceIds(original[0]), {})).toThrow();
});

test('public module resources must match the semester and be available to students', () => {
  const shared = { status: 'published', visibility: 'shared', semester: '1' };
  expect(resourceMatchesCourse('quizId', shared, '1')).toBe(true);
  expect(resourceMatchesCourse('quizId', shared, 'all')).toBe(false);
  expect(resourceMatchesCourse('flashcardId', { ...shared, visibility: 'private' }, '1')).toBe(false);
  expect(resourceMatchesCourse('quizId', { ...shared, editorialStatus: 'draft' }, '1')).toBe(false);
  expect(resourceMatchesCourse('qcmId', { ...shared, videoId: 'host-video' }, '1')).toBe(true);
  expect(resourceMatchesCourse('qcmId', shared, '1')).toBe(false);
});
