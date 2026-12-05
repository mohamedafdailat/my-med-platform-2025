import React, { useId, useState } from 'react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/config';
import { validContentSemester } from './SemesterSelect';

const transitions = {
  draft: ['in_review'],
  in_review: ['published', 'draft'],
  published: ['draft'],
  invalid: ['draft'],
};

const MAX_SOURCE_LENGTH = 500;

const statusClassNames = {
  draft: 'bg-gray-200 text-gray-800',
  in_review: 'bg-amber-100 text-amber-900',
  published: 'bg-green-100 text-green-800',
  invalid: 'bg-red-100 text-red-800',
};

const copy = {
  fr: {
    title: 'Publication du cours',
    statuses: { draft: 'Brouillon', in_review: 'En vérification', published: 'Publié', invalid: 'Statut à corriger' },
    legacy: 'Ce cours a été publié avant la mise en place de la vérification.',
    restoreDraft: 'Remettre en brouillon',
    withdraw: 'Retirer de la bibliothèque',
    review: 'Passer en vérification',
    publish: 'Publier le cours',
    reference: 'Source ou référence',
    referenceExample: 'Titre, auteur, édition ou URL',
    date: 'Date de vérification',
    publishRequirements: 'Pour publier, indiquez la source, la date de vérification et le semestre.',
    save: 'Enregistrer la référence',
    saving: 'Enregistrement…',
    saved: 'Modifications enregistrées.',
    failed: 'Impossible d’enregistrer les modifications. Actualisez le cours et réessayez.',
  },
  ar: {
    title: 'نشر الدرس',
    statuses: { draft: 'مسودة', in_review: 'قيد المراجعة', published: 'منشور', invalid: 'الحالة بحاجة إلى تصحيح' },
    legacy: 'نُشر هذا الدرس قبل بدء العمل بإجراءات المراجعة.',
    restoreDraft: 'إعادة إلى المسودة',
    withdraw: 'إزالة من المكتبة',
    review: 'إرسال للمراجعة',
    publish: 'نشر الدرس',
    reference: 'المصدر أو المرجع',
    referenceExample: 'العنوان أو المؤلف أو الطبعة أو الرابط',
    date: 'تاريخ المراجعة',
    publishRequirements: 'للنشر، حدّد المصدر وتاريخ المراجعة والفصل الدراسي.',
    save: 'حفظ المرجع',
    saving: 'جارٍ الحفظ…',
    saved: 'تم حفظ التعديلات.',
    failed: 'تعذّر حفظ التعديلات. حدّث الدرس وحاول مرة أخرى.',
  },
};

const getStatus = ({ editorialStatus }) => {
  if (editorialStatus === undefined) return 'published';
  return typeof editorialStatus === 'string' && Object.hasOwn(statusClassNames, editorialStatus)
    ? editorialStatus
    : 'invalid';
};

const readText = value => typeof value === 'string' ? value : '';

const isValidDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export default function CourseEditorialEditor({ course, language, onUpdated }) {
  const t = copy[language] || copy.fr;
  const id = useId();
  const [sourceReference, setSourceReference] = useState(readText(course.sourceReference));
  const [verifiedOn, setVerifiedOn] = useState(readText(course.verifiedOn));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const status = getStatus(course);
  const legacy = course.editorialStatus === undefined;
  const reference = sourceReference.trim();
  const validDate = isValidDate(verifiedOn);
  const validFields = reference.length <= MAX_SOURCE_LENGTH && (!verifiedOn || validDate);
  const completeReference = Boolean(validFields && reference && validDate);
  const changed = reference !== readText(course.sourceReference) || verifiedOn !== readText(course.verifiedOn);
  const canPublish = completeReference && validContentSemester(course.semester);
  const canSave = changed && validFields && (legacy || status !== 'published' || completeReference);
  const actionLabels = {
    draft: status === 'published' ? t.withdraw : t.restoreDraft,
    in_review: t.review,
    published: t.publish,
  };

  const save = async (nextStatus) => {
    setBusy(true);
    setMessage('');

    try {
      const courseRef = doc(db, 'courses', course.id);
      const fields = { sourceReference: reference, verifiedOn };
      if (nextStatus) fields.editorialStatus = nextStatus;

      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(courseRef);
        const current = snapshot.exists() && snapshot.data();
        if (!current || current.editorialStatus !== course.editorialStatus ||
          current.sourceReference !== course.sourceReference || current.verifiedOn !== course.verifiedOn) {
          throw new Error('Course editorial fields changed');
        }
        if (nextStatus === 'published' && !validContentSemester(current.semester)) {
          throw new Error('Course semester missing');
        }
        transaction.update(courseRef, { ...fields, updatedAt: serverTimestamp() });
      });

      setSourceReference(reference);
      onUpdated(course.id, fields);
      setMessage('saved');
    } catch {
      setMessage('failed');
    } finally {
      setBusy(false);
    }
  };

  const fieldClass = 'mt-1 block w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:bg-gray-100';
  const buttonClass = 'rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50';

  return (
    <fieldset disabled={busy} className="my-4 min-w-0 space-y-3 rounded-xl border border-gray-200 bg-white p-3">
      <legend className="px-1 text-sm font-semibold text-gray-900">{t.title}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClassNames[status]}`}>
          {t.statuses[status]}
        </span>
        {legacy && <p className="text-xs text-gray-600">{t.legacy}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label htmlFor={`${id}-source`} className="text-sm font-medium text-gray-700">
          {t.reference}
          <input
            id={`${id}-source`}
            className={fieldClass}
            value={sourceReference}
            onChange={event => setSourceReference(event.target.value)}
            placeholder={t.referenceExample}
            maxLength={MAX_SOURCE_LENGTH}
          />
        </label>
        <label htmlFor={`${id}-date`} className="text-sm font-medium text-gray-700">
          {t.date}
          <input
            id={`${id}-date`}
            className={fieldClass}
            type="date"
            value={verifiedOn}
            onChange={event => setVerifiedOn(event.target.value)}
          />
        </label>
      </div>
      {status === 'in_review' && !canPublish && <p className="text-xs text-amber-900">{t.publishRequirements}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} onClick={() => save()} disabled={!canSave}>
          {t.save}
        </button>
        {transitions[status].map(nextStatus => (
          <button
            key={nextStatus}
            type="button"
            className={buttonClass}
            onClick={() => save(nextStatus)}
            disabled={!validFields || (nextStatus === 'published' && !canPublish)}
          >
            {actionLabels[nextStatus]}
          </button>
        ))}
      </div>
      {busy && <p role="status" className="text-xs text-gray-600">{t.saving}</p>}
      {message && <p role={message === 'failed' ? 'alert' : 'status'} className="text-xs text-gray-700">{t[message]}</p>}
    </fieldset>
  );
}
