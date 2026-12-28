import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { WarehouseDataProvider } from './hooks/useWarehouseData';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { WarehousePage } from './pages/WarehousePage';
import { FindItemPage } from './pages/FindItemPage';
import { AddItemPage } from './pages/AddItemPage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { BoxesPage } from './pages/BoxesPage';
import { BoxDetailPage } from './pages/BoxDetailPage';
import { ScanQrPage } from './pages/ScanQrPage';
import { SettingsUsersPage } from './pages/SettingsUsersPage';
import { isSupabaseConfigured } from './lib/config';

const ProtectedApp: React.FC = () => {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return <LoginPage />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm font-semibold">
        Uruchamianie MagazynDuo…
      </div>
    );
  }

  if (!session) {
    // Zachowujemy np. /paczka/1001 po zeskanowaniu QR, aby po zalogowaniu od razu tam wrócić!
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ returnTo }} />;
  }

  return (
    <WarehouseDataProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/magazyn-ogolny" element={<WarehousePage warehouseCode="general" />} />
          <Route path="/magazyn-sprzedaz" element={<WarehousePage warehouseCode="sales" />} />
          <Route path="/znajdz" element={<FindItemPage />} />
          <Route path="/dodaj" element={<AddItemPage />} />
          <Route path="/przedmiot/:id" element={<ItemDetailPage />} />
          <Route path="/paczki" element={<BoxesPage />} />
          <Route path="/paczka/:boxNumber" element={<BoxDetailPage />} />
          <Route path="/boxes/:boxNumber" element={<BoxDetailPage />} />
          <Route path="/skanuj" element={<ScanQrPage />} />
          <Route path="/ustawienia" element={<SettingsUsersPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </WarehouseDataProvider>
  );
};

// Rejestracja Service Workera (PWA + iPhone offline shell)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/Sonialichwala-org/';
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {
      // Nie blokuj aplikacji w przypadku błędu rejestracji SW
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename="/Sonialichwala-org">
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/*" element={<ProtectedApp />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
