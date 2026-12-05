import { getCourseModules, summarizeCourseProgress } from './courseProgress';

test('legacy modules retain their identity when reordered and explicit IDs survive content edits', () => {
  const legacy = { title: { fr: 'Introduction', ar: 'مقدمة' }, content: 'Contenu' };
  const explicit = { id: 'partie-2', title: 'Comprendre' };
  const initial = getCourseModules({ lessons: [legacy, explicit, 'Ancienne leçon'] });
  const [stringLesson, afterEdit, movedLegacy] = getCourseModules({ modules: ['Ancienne leçon', { ...explicit, title: 'Nouveau titre' }, legacy] });
  expect([movedLegacy.id, afterEdit.id, stringLesson.id]).toEqual(initial.map(({ id }) => id));
});

test('resuming keeps the last existing module and ignores removed completions', () => {
  const modules = getCourseModules({ modules: [{ id: 'one' }, { id: 'two' }, null] });
  const progress = summarizeCourseProgress(modules, { lastModuleId: 'removed', completedModuleIds: ['one', 'removed'] });
  expect(progress).toMatchObject({ percent: 50, finished: false, resumeModule: { id: 'two' } });
  expect(summarizeCourseProgress(modules, { lastModuleId: 'one' }).resumeModule.id).toBe('one');
  expect(summarizeCourseProgress(modules, { completedModuleIds: ['one', 'two'] })).toMatchObject({ percent: 100, finished: true });
});

test('a PDF-only course remains resumable without needing a module migration', () => {
  const modules = getCourseModules({ modules: [], pdfStoragePath: 'courses/example.pdf' });
  expect(modules).toEqual([{ id: 'course-document', title: { fr: 'Document du cours', ar: 'وثيقة الدورة' }, courseDocument: true }]);
  expect(summarizeCourseProgress(modules, { completedModuleIds: ['course-document'] })).toMatchObject({ percent: 100, finished: true });
});
