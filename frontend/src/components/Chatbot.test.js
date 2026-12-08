import React, { act } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import Chatbot from './Chatbot';
import api from '../services/api';

let mockLanguage;
let mockUser;

jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../contexts/LanguageContext', () => ({ useLanguage: () => ({ language: mockLanguage }) }));
jest.mock('../services/api', () => ({ post: jest.fn() }));

beforeEach(() => {
  api.post.mockReset();
  mockLanguage = 'fr';
  mockUser = { uid: 'student-a' };
});

function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Ouvrir DocBuddy' }));
}

function send(question) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Ta question' }), { target: { value: question } });
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('retry keeps one copy of the failed question and sends only completed turns as context', async () => {
  api.post
    .mockResolvedValueOnce({ data: { response: 'Une première réponse.' } })
    .mockRejectedValueOnce({ status: 504, message: 'Details from the upstream provider' })
    .mockResolvedValueOnce({ data: { response: 'Une réponse à la relance.' } });

  render(<Chatbot />);
  open();
  send('Première question');
  await screen.findByText('Une première réponse.');
  send('Deuxième question');
  expect(await screen.findByRole('alert')).toHaveTextContent('La réponse prend trop de temps.');
  expect(screen.queryByText(/upstream provider/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
  await screen.findByText('Une réponse à la relance.');
  expect(screen.getAllByText('Deuxième question')).toHaveLength(1);
  expect(api.post).toHaveBeenLastCalledWith('/ai/chat', {
    message: 'Deuxième question',
    conversationHistory: [
      { role: 'user', content: 'Première question' },
      { role: 'assistant', content: 'Une première réponse.' },
    ],
  }, expect.objectContaining({ signal: expect.anything() }));
});

test('stopping a reply cancels the request and a late result cannot replace the retry', async () => {
  const stopped = deferred();
  const retried = deferred();
  api.post.mockReturnValueOnce(stopped.promise).mockReturnValueOnce(retried.promise);

  render(<Chatbot />);
  open();
  send('Question à relancer');
  fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }));
  expect(api.post.mock.calls[0][2].signal.aborted).toBe(true);
  expect(screen.getByRole('status')).toHaveTextContent('Réponse interrompue.');
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

  await act(async () => stopped.resolve({ data: { response: 'Ancienne réponse' } }));
  expect(screen.queryByText('Ancienne réponse')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Arrêter' })).toBeVisible();
  await act(async () => retried.resolve({ data: { response: 'Nouvelle réponse' } }));
  expect(screen.getByText('Nouvelle réponse')).toBeVisible();
  expect(screen.getAllByText('Question à relancer')).toHaveLength(1);
});

test('a new conversation starts immediately after cancelling the old one', async () => {
  const old = deferred();
  api.post.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: { response: 'Réponse de la nouvelle conversation' } });
  render(<Chatbot />);
  open();
  send('Question à effacer');
  fireEvent.click(screen.getByRole('button', { name: 'Nouvelle conversation' }));
  expect(api.post.mock.calls[0][2].signal.aborted).toBe(true);
  expect(screen.getByRole('textbox', { name: 'Ta question' })).toBeEnabled();
  expect(screen.queryByText('Question à effacer')).not.toBeInTheDocument();

  send('Question suivante');
  await screen.findByText('Réponse de la nouvelle conversation');
  await act(async () => old.resolve({ data: { response: 'Réponse obsolète' } }));
  expect(screen.queryByText('Réponse obsolète')).not.toBeInTheDocument();
  expect(api.post.mock.calls[1][1].conversationHistory).toEqual([]);
});

test('a different account cannot see the previous account’s transcript or pending response', async () => {
  const previous = deferred();
  api.post.mockResolvedValueOnce({ data: { response: 'Réponse du premier compte' } }).mockReturnValueOnce(previous.promise);
  const { rerender } = render(<Chatbot />);
  open();
  send('Première question privée');
  await screen.findByText('Réponse du premier compte');
  send('Deuxième question privée');

  mockUser = { uid: 'student-b' };
  rerender(<Chatbot />);
  expect(api.post.mock.calls[1][2].signal.aborted).toBe(true);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  open();
  await act(async () => previous.resolve({ data: { response: 'Réponse tardive du premier compte' } }));
  expect(screen.queryByText(/premier compte|question privée/i)).not.toBeInTheDocument();
});

test('assistant Markdown uses real headings, nested lists and tables while the question stays plain', async () => {
  const markdown = [
    '### Une fiche de révision',
    '',
    '1. **Premier point**',
    '   - Un sous-point.',
    '2. Deuxième point.',
    '',
    '---',
    '',
    '| Phase | Résultat |',
    '| --- | --- |',
    '| Révision | Synthèse |',
  ].join('\n');
  api.post.mockResolvedValueOnce({ data: { response: markdown } });
  const { container } = render(<Chatbot />);
  open();
  send('### Ma question');

  expect(await screen.findByRole('heading', { name: 'Une fiche de révision', level: 3 })).toBeVisible();
  expect(screen.getByText('### Ma question')).toBeVisible();
  expect(screen.getByText('Premier point').tagName).toBe('STRONG');
  expect(container.querySelector('.docbuddy-answer ol ul')).toHaveTextContent('Un sous-point.');
  expect(screen.getByRole('separator')).toBeInTheDocument();
  expect(screen.getByRole('table').closest('.docbuddy-table-scroll')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Phase' })).toBeVisible();
  expect(screen.getByRole('cell', { name: 'Synthèse' })).toBeVisible();
});

test('assistant markup cannot create raw HTML controls or automatically load remote images', async () => {
  api.post.mockResolvedValueOnce({
    data: {
      response: '<button>Un contrôle externe</button>\n\n![Image externe](https://example.test/asset.png)\n\n[Référence](https://example.test/source)\n\n[Fichier local](file:///notes.txt)',
    },
  });
  render(<Chatbot />);
  open();
  send('Une réponse avec références');

  const reference = await screen.findByRole('link', { name: 'Référence' });
  expect(reference).toHaveAttribute('href', 'https://example.test/source');
  expect(reference).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.queryByRole('button', { name: 'Un contrôle externe' })).not.toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'Image externe' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Fichier local' })).not.toBeInTheDocument();
});

test('a truncated reply can be continued without repeating its question', async () => {
  api.post
    .mockResolvedValueOnce({ data: { response: '### Première partie\n\nUn point important.', truncated: true } })
    .mockResolvedValueOnce({ data: { response: 'Voici la suite.' } });
  render(<Chatbot />);
  open();
  send('Explique cette notion');

  const continuation = await screen.findByRole('button', { name: 'Continuer la réponse' });
  expect(screen.getByRole('status')).toHaveTextContent('atteint la limite de longueur');
  fireEvent.click(continuation);
  expect(await screen.findByText('Voici la suite.')).toBeVisible();
  expect(screen.getAllByText('Explique cette notion')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Continuer la réponse' })).not.toBeInTheDocument();
  expect(api.post).toHaveBeenLastCalledWith('/ai/chat', {
    message: expect.stringContaining('à partir du dernier point'),
    conversationHistory: [
      { role: 'user', content: 'Explique cette notion' },
      { role: 'assistant', content: expect.stringContaining('Un point important.') },
    ],
  }, expect.objectContaining({ signal: expect.anything() }));
});

test('Arabic controls and starter questions are available, and Escape restores focus', () => {
  mockLanguage = 'ar';
  const { container } = render(<Chatbot />);
  const trigger = screen.getByRole('button', { name: 'فتح DocBuddy' });
  fireEvent.click(trigger);
  expect(container.querySelector('.docbuddy')).toHaveAttribute('dir', 'rtl');
  const prompt = 'اشرح لي دورة القلب ببساطة.';
  fireEvent.click(screen.getByRole('button', { name: prompt }));
  const input = screen.getByRole('textbox', { name: 'سؤالك' });
  expect(input).toHaveValue(prompt);
  expect(input).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
