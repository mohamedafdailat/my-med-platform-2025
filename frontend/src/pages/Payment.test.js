import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LanguageProvider } from '../contexts/LanguageContext';
import Payment from './Payment';
import Subscription from './Subscription';

jest.mock('../contexts/AuthContext', () => ({ useAuth: jest.fn() }));

const mount = (path) => {
  useAuth.mockReturnValue({ user: null, loading: false });
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/subscription" element={<Subscription />} />
          <Route path="/payment/:plan" element={<Payment />} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>
  );
};

test('annual premium keeps its published price from the subscription page through the recap', async () => {
  const { container } = mount('/subscription');
  fireEvent.click(screen.getByRole('button', { name: 'Annuel' }));
  const premium = screen.getByRole('article', { name: 'Premium Révision' });
  expect(within(premium).getByText(/790\s*MAD/)).toBeInTheDocument();
  fireEvent.click(within(premium).getByRole('link', { name: /Voir le récapitulatif/ }));

  const recap = await screen.findByRole('region', { name: 'Formule sélectionnée' });
  expect(within(recap).getByRole('heading', { name: 'Premium Révision' })).toBeInTheDocument();
  expect(within(recap).getByText(/790\s*MAD/)).toBeInTheDocument();
  expect(within(recap).getByText('12 mois')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /paiement en ligne est actuellement indisponible/i })).toBeInTheDocument();
  expect(container.querySelector('form, input')).toBeNull();

  fireEvent.click(within(recap).getByRole('link', { name: 'Mensuel' }));
  expect(await within(recap).findByText(/79\s*MAD/)).toBeInTheDocument();
  expect(within(recap).getByText('1 mois')).toBeInTheDocument();
});

test.each([
  ['/payment/mensuel', 'Étudiant Plus', 49, '1 mois'],
  ['/payment/etudiant?billingCycle=annual&amount=1&discount=80&currency=USD', 'Étudiant Plus', 490, '12 mois'],
  ['/payment/annuel?billingCycle=monthly', 'Annuel Étudiant', 399, '12 mois'],
])('resolves %s from the shared catalog', (path, planName, amount, duration) => {
  mount(path);
  const recap = screen.getByRole('region', { name: 'Formule sélectionnée' });
  expect(within(recap).getByRole('heading', { name: planName })).toBeInTheDocument();
  expect(within(recap).getByText(new RegExp(`^${amount}\\s*MAD$`))).toBeInTheDocument();
  expect(within(recap).getByText(duration)).toBeInTheDocument();
});

test('the legacy free plan can lead to registration', () => {
  mount('/payment/free');
  expect(screen.getByRole('heading', { name: 'Compte gratuit' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Créer mon profil' })).toHaveAttribute('href', '/register');
});

test('switching to Arabic on the subscription page carries through to the recap', async () => {
  mount('/subscription');
  fireEvent.click(screen.getByRole('button', { name: 'العربية' }));
  const annualPlan = screen.getByRole('article', { name: 'الخطة السنوية للطالب' });
  fireEvent.click(within(annualPlan).getByRole('link', { name: /عرض الملخّص/ }));

  const heading = await screen.findByRole('heading', { name: 'الخطة السنوية للطالب' });
  expect(heading.closest('[dir]')).toHaveAttribute('dir', 'rtl');
  expect(screen.getByText('ما يعادل شهرياً')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'تواصل معنا' })).toHaveAttribute('href', '/contact');
});

test('an unknown plan displays the Arabic recovery page', () => {
  mount('/payment/inconnu');
  fireEvent.click(screen.getByRole('button', { name: 'العربية' }));
  const heading = screen.getByRole('heading', { name: 'لم يتم العثور على الخطة' });
  expect(heading.closest('[dir]')).toHaveAttribute('dir', 'rtl');
  expect(screen.getByRole('link', { name: 'قارن الخطط' })).toHaveAttribute('href', '/subscription');
});
