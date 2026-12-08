import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Videos from './Videos';
import { getVisibleDocuments } from '../services/contentService';

let mockUser;
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../contexts/LanguageContext', () => ({ useLanguage: () => ({ language: 'fr' }) }));
jest.mock('../services/contentService', () => ({ getVisibleDocuments: jest.fn() }));
const video = (id, title) => ({ id, data: () => ({ title, semester: '1', storagePath: `videos/${id}.mp4` }) });
const view = () => <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Videos /></MemoryRouter>;
beforeEach(() => { jest.clearAllMocks(); mockUser = { uid: 'student', semester: '1', customClaims: { role: 'student' } }; });

test('failed catalog can be retried without disclosing backend error details', async () => {
  getVisibleDocuments.mockRejectedValueOnce(new Error('Sensitive upstream detail')).mockResolvedValueOnce([video('lecture', 'Cours autorisé')]);
  const { container } = render(view());
  expect(await screen.findByRole('alert')).not.toHaveTextContent('Sensitive upstream');
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer', exact: true }));
  await waitFor(() => expect(container.querySelectorAll('.vl-card')).toHaveLength(1));
  expect(container.querySelector('video, iframe')).toBeNull();
  expect(container.querySelector('.vl-card-art')).toHaveAttribute('href', '/videos/lecture');
});

test('late response from an old account cannot replace the current library', async () => {
  let resolveOld;
  getVisibleDocuments.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; })).mockResolvedValueOnce([video('second', 'Bibliothèque du second compte')]);
  const { rerender, container } = render(view());
  mockUser = { uid: 'second-account', semester: '2', customClaims: { role: 'student' } };
  rerender(view());
  await waitFor(() => expect(container.querySelector('.vl-card h3')).toHaveTextContent('Bibliothèque du second compte'));
  await act(async () => resolveOld([video('old', 'Bibliothèque privée précédente')]));
  expect(screen.queryByText('Bibliothèque privée précédente')).not.toBeInTheDocument();
  expect(container.querySelector('.vl-card h3')).toHaveTextContent('Bibliothèque du second compte');
});

test('catalog preferences survive video navigation and replace history entries', async () => {
  getVisibleDocuments.mockResolvedValue([{
    id: 'cardio',
    data: () => ({ title: 'Anatomie du cœur', category: 'cardiology', storagePath: 'videos/cardio.mp4' }),
  }]);

  const Navigation = () => {
    const location = useLocation();
    const navigate = useNavigate();
    return <>
      <output aria-label="Current route">{location.pathname}{location.search}</output>
      <output aria-label="Catalog return search">{location.state?.videoLibrarySearch}</output>
      <button type="button" onClick={() => navigate(-1)}>Browser back</button>
    </>;
  };

  render(
    <MemoryRouter initialEntries={['/dashboard', '/videos?category=cardiology&sort=title&view=list&q=anatomie']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Navigation />
      <Routes>
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
        <Route path="/videos" element={<Videos />} />
        <Route path="/videos/:id" element={<h1>Player</h1>} />
      </Routes>
    </MemoryRouter>
  );

  const search = screen.getByRole('searchbox');
  expect(search).toHaveValue('anatomie');
  expect(screen.getByRole('combobox')).toHaveValue('title');
  expect(screen.getByRole('button', { name: 'Affichage en liste' })).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByRole('button', { name: /Cardiologie/ })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.change(search, { target: { value: 'ana' } });
  fireEvent.change(search, { target: { value: 'cœur' } });
  const currentSearch = '?category=cardiology&sort=title&view=list&q=c%C5%93ur';
  expect(screen.getByLabelText('Current route')).toHaveTextContent(`/videos${currentSearch}`);

  fireEvent.click(screen.getByRole('link', { name: 'Anatomie du cœur', exact: true }));
  expect(await screen.findByRole('heading', { name: 'Player' })).toBeInTheDocument();
  expect(screen.getByLabelText('Current route')).toHaveTextContent(/^\/videos\/cardio$/);
  expect(screen.getByLabelText('Catalog return search')).toHaveTextContent(currentSearch);

  fireEvent.click(screen.getByRole('button', { name: 'Browser back' }));
  expect(await screen.findByRole('searchbox')).toHaveValue('cœur');
  expect(screen.getByRole('button', { name: 'Affichage en liste' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Browser back' }));
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
});
