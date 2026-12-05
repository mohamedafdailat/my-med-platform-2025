const localizedValues = (value) => typeof value === 'string'
  ? value
  : [value?.fr || '', value?.ar || ''];

const legacyModuleId = (module) => {
  const source = JSON.stringify([
    localizedValues(module.title), localizedValues(module.content),
    module.pdfUrl || module.fileUrl || '', module.videoUrl || module.youtubeUrl || '',
  ]);
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
  }
  return `legacy-${(hash >>> 0).toString(36)}`;
};

export const getCourseModules = (course) => {
  const entries = Array.isArray(course?.modules) ? course.modules : course?.lessons;
  const modules = (Array.isArray(entries) ? entries : []).flatMap((entry) => {
    if (typeof entry === 'string') return [{ content: entry }];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    return [{ ...entry, content: entry.content || entry.description || (entry.fr || entry.ar ? entry : null) }];
  });
  if (!modules.length && (course?.pdfStoragePath || course?.filePath || course?.pdfUrl)) {
    return [{ id: 'course-document', title: { fr: 'Document du cours', ar: 'وثيقة الدورة' }, courseDocument: true }];
  }
  const moduleIds = modules.map(({ id }) => {
    const value = typeof id === 'string' || typeof id === 'number' ? String(id).trim() : '';
    return value.length <= 160 ? value : '';
  });
  const reserved = new Set(moduleIds.filter(Boolean));
  const used = new Set();
  return modules.map((module, index) => {
    let id = moduleIds[index];
    if (!id || used.has(id)) {
      const base = legacyModuleId(module);
      id = base;
      let suffix = 1;
      while (used.has(id) || reserved.has(id)) id = `${base}-${suffix++}`;
    }
    used.add(id);
    return { ...module, id };
  });
};

export const summarizeCourseProgress = (modules, saved) => {
  const completed = new Set(Array.isArray(saved?.completedModuleIds) ? saved.completedModuleIds : []);
  const completedCount = modules.filter(({ id }) => completed.has(id)).length;
  const finished = Boolean(modules.length) && completedCount === modules.length;
  const resumeModule = modules.find(({ id }) => id === saved?.lastModuleId)
    || modules.find(({ id }) => !completed.has(id))
    || modules[0];
  return {
    completed,
    percent: finished ? 100 : Math.min(99, Math.round((completedCount / (modules.length || 1)) * 100)),
    resumeModule,
    finished,
  };
};
