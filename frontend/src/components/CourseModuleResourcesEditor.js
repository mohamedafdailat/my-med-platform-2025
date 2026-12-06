import React, { useId, useRef, useState } from 'react';
import { collection, doc, getDocsFromServer, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { db } from '../firebase/config';
import { getCourseModules } from '../utils/courseProgress';
import {
  moduleResourceCollections, moduleResourceFields, readModuleResourceIds, resourceMatchesCourse, updateModuleResources,
} from '../utils/courseModuleResources';
import { quizText } from '../utils/quizzes';

const copy = {
  fr: {
    heading: 'Ressources par module', module: 'Module', none: 'Aucune ressource', unavailable: 'Ressource indisponible',
    fields: { videoId: 'Vidéo', quizId: 'Quiz', qcmId: 'QCM de la vidéo', flashcardId: 'Flashcards' },
    replaceHint: 'Retirez ou remplacez les ressources indisponibles pour enregistrer.',
    load: 'Chargement des ressources…', loadError: 'Impossible de charger les ressources.', retry: 'Réessayer',
    save: 'Enregistrer les liaisons', saving: 'Enregistrement…', saved: 'Liaisons enregistrées.',
    saveError: 'Impossible d’enregistrer. Actualisez le cours et vérifiez les ressources sélectionnées.',
  },
  ar: {
    heading: 'موارد الوحدات', module: 'الوحدة', none: 'بدون مورد', unavailable: 'المورد غير متاح',
    fields: { videoId: 'الفيديو', quizId: 'الاختبار', qcmId: 'أسئلة الاختيار المتعدد للفيديو', flashcardId: 'بطاقات المراجعة' },
    replaceHint: 'أزل الموارد غير المتاحة أو استبدلها لتتمكن من الحفظ.',
    load: 'جارٍ تحميل الموارد…', loadError: 'تعذّر تحميل الموارد.', retry: 'إعادة المحاولة',
    save: 'حفظ الروابط', saving: 'جارٍ الحفظ…', saved: 'تم حفظ الروابط.',
    saveError: 'تعذّر الحفظ. حدّث الدرس وتحقّق من الموارد المختارة.',
  },
};

export function useCourseModuleResourceCatalog() {
  const [resources, setResources] = useState(null);
  const [error, setError] = useState(false);
  const active = useRef(false);

  const load = async () => {
    if (resources || active.current) return;
    active.current = true;
    setError(false);
    try {
      const entries = await Promise.all(moduleResourceFields.map(async field => {
        const ref = collection(db, moduleResourceCollections[field]);
        const shared = field === 'quizId' || field === 'flashcardId';
        const snapshot = await getDocsFromServer(shared ? query(ref, where('visibility', '==', 'shared')) : ref);
        const choices = snapshot.docs.map(item => {
          const { title, name, semester, status, editorialStatus, visibility, videoId } = item.data();
          return { id: item.id, title: title || name, semester, status, editorialStatus, visibility, videoId };
        });
        return [field, choices];
      }));
      setResources(Object.fromEntries(entries));
    } catch {
      setError(true);
    } finally {
      active.current = false;
    }
  };

  return { resources, error, load };
}

function ModuleResourceSelect({ field, value, options, onChange, t, language }) {
  const id = useId();
  const unavailable = value && !options.some(resource => resource.id === value);
  return (
    <label htmlFor={id} className="min-w-0 text-sm font-medium text-gray-700">
      {t.fields[field]}
      <select
        id={id}
        value={value}
        className="mt-1 block w-full min-w-0 rounded-lg border border-gray-300 bg-white px-2 py-2 text-gray-900"
        onChange={event => onChange(field, event.target.value)}
      >
        <option value="">{t.none}</option>
        {unavailable && <option value={value}>{t.unavailable} ({value})</option>}
        {options.map(resource => (
          <option key={resource.id} value={resource.id}>
            {quizText(resource.title, language, resource.id)} {resource.semester === 'all' ? '' : `(S${resource.semester})`}
          </option>
        ))}
      </select>
    </label>
  );
}

function ModuleEditor({ module, index, course, resources, language, t, busyModule, setBusyModule, onUpdated }) {
  const expected = readModuleResourceIds(module);
  const [selection, setSelection] = useState(expected);
  const [message, setMessage] = useState('');
  const allowedVideos = new Set(resources.videoId
    .filter(video => resourceMatchesCourse('videoId', video, course.semester)).map(video => video.id));
  const options = Object.fromEntries(moduleResourceFields.map(field => [field, resources[field]
    .filter(resource => resourceMatchesCourse(field, resource, course.semester) &&
      (field !== 'qcmId' || allowedVideos.has(resource.videoId)))
    .sort((a, b) => quizText(a.title, language, a.id).localeCompare(quizText(b.title, language, b.id), language))]));
  const changed = moduleResourceFields.some(field => selection[field] !== expected[field]);
  const hasUnavailable = moduleResourceFields.some(field => selection[field] && !options[field].some(resource => resource.id === selection[field]));

  const change = (field, value) => {
    setMessage('');
    setSelection(previous => ({ ...previous, [field]: value }));
  };

  const save = async () => {
    setBusyModule(module.id);
    setMessage('');
    try {
      const courseRef = doc(db, 'courses', course.id);
      const modules = await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(courseRef);
        if (!snapshot.exists()) throw new Error('Course no longer exists');
        const current = snapshot.data();
        const updatedModules = updateModuleResources(current, module.id, expected, selection);

        await Promise.all(moduleResourceFields.filter(field => selection[field]).map(async field => {
          const resource = await transaction.get(doc(db, moduleResourceCollections[field], selection[field]));
          if (!resource.exists() || !resourceMatchesCourse(field, resource.data(), current.semester)) {
            throw new Error('Resource no longer available');
          }
          if (field === 'qcmId') {
            const video = await transaction.get(doc(db, 'videos', resource.data().videoId));
            if (!video.exists() || !resourceMatchesCourse('videoId', video.data(), current.semester)) {
              throw new Error('QCM video no longer available');
            }
          }
        }));
        transaction.update(courseRef, { modules: updatedModules, updatedAt: serverTimestamp() });
        return updatedModules;
      });
      onUpdated(course.id, { modules });
      setMessage('saved');
    } catch {
      setMessage('saveError');
    } finally {
      setBusyModule(null);
    }
  };

  return (
    <fieldset disabled={busyModule !== null} className="min-w-0 space-y-3 rounded-lg border border-gray-200 p-3">
      <legend className="break-words px-1 text-sm font-semibold text-gray-800">
        {quizText(module.title, language, `${t.module} ${index + 1}`)}
      </legend>
      <div className="grid gap-3 md:grid-cols-2">
        {moduleResourceFields.map(field => (
          <ModuleResourceSelect
            key={field} field={field} value={selection[field]} options={options[field]}
            onChange={change} language={language} t={t}
          />
        ))}
      </div>
      {hasUnavailable && <p className="text-xs text-amber-900">{t.replaceHint}</p>}
      <button
        type="button" onClick={save} disabled={!changed || hasUnavailable}
        className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
      >
        {busyModule === module.id ? t.saving : t.save}
      </button>
      {message && <p role={message === 'saveError' ? 'alert' : 'status'} className="text-xs text-gray-700">{t[message]}</p>}
    </fieldset>
  );
}

export default function CourseModuleResourcesEditor({ course, catalog, language, onUpdated }) {
  const t = copy[language] || copy.fr;
  const [opened, setOpened] = useState(false);
  const [busyModule, setBusyModule] = useState(null);
  const modules = getCourseModules(course);
  if (!modules.length) return null;

  const toggle = (event) => {
    const open = event.currentTarget.open;
    setOpened(open);
    if (open) catalog.load();
  };

  return (
    <details onToggle={toggle} className="my-4 min-w-0 rounded-xl border border-gray-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-semibold text-gray-900">{t.heading}</summary>
      {opened && !catalog.resources && (
        <div className="mt-3 space-y-2">
          {catalog.error ? (
            <>
              <p role="alert" className="text-sm text-red-700">{t.loadError}</p>
              <button type="button" onClick={catalog.load} className="text-sm font-semibold text-blue-700">{t.retry}</button>
            </>
          ) : <p role="status" className="text-sm text-gray-600">{t.load}</p>}
        </div>
      )}
      {opened && catalog.resources && (
        <div className="mt-3 space-y-2">
          {modules.map((module, index) => (
            <ModuleEditor
              key={module.id} module={module} index={index} course={course} resources={catalog.resources} language={language}
              t={t} busyModule={busyModule} setBusyModule={setBusyModule} onUpdated={onUpdated}
            />
          ))}
        </div>
      )}
    </details>
  );
}
