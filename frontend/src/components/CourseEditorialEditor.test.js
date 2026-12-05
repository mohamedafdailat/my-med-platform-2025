import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import CourseEditorialEditor from './CourseEditorialEditor';

jest.mock('../firebase/config', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  runTransaction: jest.fn(),
  serverTimestamp: jest.fn(),
}));

let stored;
const transaction = {
  get: jest.fn(),
  update: jest.fn(),
};

function Editor({ course: initialCourse, language = 'fr' }) {
  const [course, setCourse] = useState(initialCourse);
  return (
    <CourseEditorialEditor
      course={course}
      language={language}
      onUpdated={(id, changes) => setCourse(current => ({ ...current, ...changes }))}
    />
  );
}

beforeEach(() => {
  doc.mockReturnValue('course-reference');
  serverTimestamp.mockReturnValue('server-time');
  transaction.get.mockImplementation(async () => ({ exists: () => true, data: () => stored }));
  transaction.update.mockImplementation((reference, changes) => { stored = { ...stored, ...changes }; });
  runTransaction.mockImplementation((db, update) => update(transaction));
});

test('a draft must go through review and have a source and date before publication', async () => {
  stored = { id: 'course', editorialStatus: 'draft', semester: '1', sourceReference: '', verifiedOn: '' };
  render(<Editor course={stored} />);

  expect(screen.queryByRole('button', { name: 'Publier le cours' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Passer en vérification' }));
  await screen.findByText('En vérification');

  const publish = screen.getByRole('button', { name: 'Publier le cours' });
  expect(publish).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Source ou référence'), { target: { value: '  Manuel de référence  ' } });
  expect(publish).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Date de vérification'), { target: { value: '2026-11-18' } });
  expect(publish).toBeEnabled();
  fireEvent.click(publish);

  await screen.findByText('Publié');
  expect(stored).toMatchObject({ editorialStatus: 'published', sourceReference: 'Manuel de référence', verifiedOn: '2026-11-18' });
  expect(transaction.update).toHaveBeenCalledTimes(2);
});

test('a legacy course remains published until it is withdrawn', async () => {
  stored = { id: 'legacy', semester: 'all' };
  render(<Editor course={stored} language="ar" />);

  expect(screen.getByText('منشور')).toBeInTheDocument();
  expect(transaction.update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'إزالة من المكتبة' }));

  await screen.findByText('مسودة');
  expect(stored.editorialStatus).toBe('draft');
});

test('a stale editor cannot overwrite another saved state', async () => {
  const course = { id: 'course', editorialStatus: 'draft', semester: '1' };
  stored = { ...course, editorialStatus: 'in_review' };
  render(<Editor course={course} />);

  fireEvent.click(screen.getByRole('button', { name: 'Passer en vérification' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Actualisez le cours');
  expect(transaction.update).not.toHaveBeenCalled();
});
