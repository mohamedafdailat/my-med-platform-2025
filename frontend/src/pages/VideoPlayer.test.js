import React from 'react';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { doc, getDoc, getDocFromServer } from 'firebase/firestore';
import { getVisibleDocuments } from '../services/contentService';
import { resolveMediaUrl } from '../services/mediaService';
import VideoPlayer from './VideoPlayer';

const mockUser = { uid: 'student', semester: '1', customClaims: { role: 'student' } };
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../contexts/LanguageContext', () => ({ useLanguage: () => ({ language: 'fr' }) }));
jest.mock('../firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn(), getDocFromServer: jest.fn() }));
jest.mock('../services/contentService', () => ({ getVisibleDocuments: jest.fn() }));
jest.mock('../services/mediaService', () => ({ resolveMediaUrl: jest.fn() }));
jest.mock('./FlashcardGenerator', () => () => null);
jest.mock('./QCMPlayer', () => () => null);

const mount = (path = '/videos/lecture') => render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Routes><Route path="/videos/:id" element={<VideoPlayer />} /></Routes></MemoryRouter>);
let createYouTubePlayer;

beforeEach(() => {
  jest.clearAllMocks();
  getDoc.mockResolvedValue({ id: 'lecture', exists: () => true, data: () => ({ title: 'Anatomie du cœur', youtubeId: 'dQw4w9WgXcQ' }) });
  resolveMediaUrl.mockImplementation(async (_kind, _id, url) => url);
  getVisibleDocuments.mockResolvedValue([]);
  createYouTubePlayer = jest.fn(() => ({ destroy: jest.fn() }));
  window.YT = { Player: createYouTubePlayer };
});
afterEach(() => { delete window.YT; });

test('optional resource failures do not hide the authorized video', async () => {
  getVisibleDocuments.mockRejectedValue(new Error('permission-denied'));
  mount();
  expect(await screen.findByRole('heading', { level: 1, name: 'Anatomie du cœur' })).toBeInTheDocument();
  expect(await screen.findByText(/ressources complémentaires/)).toBeInTheDocument();
  expect(await screen.findByTitle('Anatomie du cœur')).toHaveAttribute('src', expect.stringContaining('youtube-nocookie.com/embed/dQw4w9WgXcQ'));
});

test('YouTube configuration error offers a direct link and retries only the player', async () => {
  getDoc.mockResolvedValue({
    id: 'lecture',
    exists: () => true,
    data: () => ({ title: 'Anatomie du cœur', youtubeId: 'dQw4w9WgXcQ', summary: 'Résumé du cours' }),
  });
  mount({ pathname: '/videos/lecture', state: { videoLibrarySearch: '?q=cardio&view=list' } });
  const frame = await screen.findByTitle('Anatomie du cœur');
  expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  const embedUrl = new URL(frame.src);
  expect(embedUrl.searchParams.get('origin')).toBe(window.location.origin);
  expect(embedUrl.searchParams.get('enablejsapi')).toBe('1');
  expect(screen.getByRole('link', { name: 'Retour à la bibliothèque' })).toHaveAttribute('href', '/videos?q=cardio&view=list');
  fireEvent.click(screen.getByRole('button', { name: 'Résumé', exact: true }));
  act(() => createYouTubePlayer.mock.calls[0][1].events.onError({ data: 153 }));
  expect(screen.getByRole('alert')).toHaveTextContent('YouTube n’a pas pu identifier cette page.');
  expect(screen.getByRole('link', { name: 'Ouvrir sur YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  expect(screen.getByText('Résumé du cours')).toBeInTheDocument();
  expect(screen.queryByTitle('Anatomie du cœur')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer', exact: true }));
  expect(await screen.findByTitle('Anatomie du cœur')).not.toBe(frame);
  expect(createYouTubePlayer).toHaveBeenCalledTimes(2);
  expect(getDoc).toHaveBeenCalledTimes(1);
  expect(resolveMediaUrl).not.toHaveBeenCalled();
});

test.each([101, 150])('YouTube embed restriction %s retains the direct link', async code => {
  mount();
  await screen.findByTitle('Anatomie du cœur');
  act(() => createYouTubePlayer.mock.calls[0][1].events.onError({ data: code }));
  expect(screen.getByRole('alert')).toHaveTextContent('Lecture intégrée désactivée');
  expect(screen.getByRole('link', { name: 'Ouvrir sur YouTube' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Réessayer', exact: true })).toBeNull();
});

test('a blocked YouTube API script still allows standard embed and direct access', async () => {
  delete window.YT;
  mount();
  const script = await waitFor(() => {
    const element = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    expect(element).not.toBeNull();
    return element;
  });
  fireEvent.error(script);
  const frame = await screen.findByTitle('Anatomie du cœur');
  expect(new URL(frame.src).searchParams.has('enablejsapi')).toBe(false);
  expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  expect(screen.getByRole('link', { name: 'Ouvrir sur YouTube' })).toBeVisible();
});

test('inactive videos are rejected before resolving media or loading related content', async () => {
  getDoc.mockResolvedValue({ exists: () => true, data: () => ({ status: 'inactive', storagePath: 'videos/private.mp4' }) });
  mount();
  expect(await screen.findByText('Vidéo introuvable')).toBeInTheDocument();
  expect(resolveMediaUrl).not.toHaveBeenCalled();
  expect(getVisibleDocuments).not.toHaveBeenCalled();
});

test('malformed legacy flashcards cannot hide a playable video', async () => {
  getVisibleDocuments.mockImplementation(async name => name === 'flashcards' ? [{ id: 'legacy', data: () => ({ videoId: 'lecture', cards: [null, false, { question: 'Question', answer: 'Réponse' }] }) }] : []);
  mount();
  expect(await screen.findByRole('heading', { level: 1, name: 'Anatomie du cœur' })).toBeInTheDocument();
  await screen.findByRole('button', { name: 'Cartes Flash (1)' });
  expect(await screen.findByTitle('Anatomie du cœur')).toBeInTheDocument();
});

test('retry renews protected playback URL and keeps the playback position', async () => {
  getDoc.mockResolvedValue({ id: 'lecture', exists: () => true, data: () => ({ title: 'Cours protégé', storagePath: 'videos/private.mp4' }) });
  resolveMediaUrl.mockResolvedValueOnce('https://storage.example.test/video?signature=first').mockResolvedValueOnce('https://storage.example.test/video?signature=renewed');
  const { container } = mount();
  await screen.findByRole('heading', { level: 1, name: 'Cours protégé' });
  await waitFor(() => expect(container.querySelector('source')).toHaveAttribute('src', expect.stringContaining('first')));
  let player = container.querySelector('video');
  player.currentTime = 125;
  fireEvent.timeUpdate(player);
  fireEvent.error(player.querySelector('source'));
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer', exact: true }));
  await waitFor(() => expect(container.querySelector('source')).toHaveAttribute('src', expect.stringContaining('renewed')));
  player = container.querySelector('video');
  fireEvent.loadedMetadata(player);
  expect(player.currentTime).toBe(125);
  expect(resolveMediaUrl).toHaveBeenCalledTimes(2);
  expect(getDoc).toHaveBeenCalledTimes(1);
});

test('a signing failure stays inside the player and leaves the course description available', async () => {
  getDoc.mockResolvedValue({
    id: 'lecture',
    exists: () => true,
    data: () => ({ title: 'Cours protégé', description: 'Contenu du cours', storagePath: 'videos/private.mp4' }),
  });
  resolveMediaUrl.mockRejectedValueOnce(new Error('private upstream details')).mockResolvedValueOnce('https://storage.example.test/video?signature=renewed');
  const { container } = mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger la vidéo');
  expect(screen.getByRole('alert')).not.toHaveTextContent('private upstream details');
  expect(screen.getByText('Contenu du cours')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer', exact: true }));
  await waitFor(() => expect(container.querySelector('source')).toHaveAttribute('src', expect.stringContaining('renewed')));
});

test('a QCM link opens the requested questionnaire on the hosting video', async () => {
  doc.mockImplementation((_db, collection, id) => ({ collection, id }));
  getDocFromServer.mockImplementation(async ({ collection, id }) => ({
    id,
    exists: () => true,
    data: () => collection === 'qcms'
      ? { title: 'QCM lié au cours', videoId: 'lecture', questions: [] }
      : { title: 'Anatomie du cœur' },
  }));
  mount('/videos/lecture?qcm=linked');
  expect(await screen.findByRole('heading', { name: 'QCM lié au cours' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Vidéo indisponible');
  expect(screen.getByRole('button', { name: 'QCM (1)' })).toHaveAttribute('aria-pressed', 'true');
  expect(getVisibleDocuments).not.toHaveBeenCalled();
});
