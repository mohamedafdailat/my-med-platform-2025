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
