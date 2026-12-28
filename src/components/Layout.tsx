import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Box,
  Home,
  Menu,
  Plus,
  QrCode,
  Search,
  Settings,
  ShoppingBag,
  Warehouse,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { OfflineBanner } from './OfflineBanner';
import { SyncConflictModal } from './SyncConflictModal';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { ROLE_LABELS } from '../lib/text';

interface LayoutProps {
  children: React.ReactNode;
}

const navItems = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/magazyn-ogolny', label: 'Magazyn ogólny', icon: Warehouse },
  { to: '/magazyn-sprzedaz', label: 'Magazyn na sprzedaż', icon: ShoppingBag },
  { to: '/znajdz', label: 'Znajdź przedmiot', icon: Search, highlight: true },
  { to: '/dodaj', label: 'Dodaj przedmiot', icon: Plus },
  { to: '/paczki', label: 'Paczki', icon: Box },
  { to: '/skanuj', label: 'Skanuj QR', icon: QrCode },
  { to: '/ustawienia', label: 'Użytkownicy i ustawienia', icon: Settings },
];

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { toast, clearToast } = useWarehouseData();
  const { profile, role } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const currentLabel =
    navItems.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))?.label ||
    'MagazynDuo';

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex lg:w-68 xl:w-72 flex-col bg-white border-r border-slate-200/80 fixed inset-y-0 left-0 z-30 w-64">
        <div className="px-5 py-5 border-b border-slate-100 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-700 text-white flex items-center justify-center font-black text-lg shadow-sm">
            M
          </div>
          <div>
            <div className="font-extrabold text-slate-900 leading-tight">MagazynDuo</div>
            <div className="text-[11px] font-medium text-slate-500">Ogólny & Na sprzedaż</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                    isActive
                      ? item.highlight
                        ? 'bg-brand-700 text-white shadow-sm'
                        : 'bg-brand-50 text-brand-800'
                      : item.highlight
                        ? 'bg-brand-50/70 text-brand-800 hover:bg-brand-100'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-4.5 h-4.5 shrink-0 w-5 h-5" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100">
          <div className="rounded-xl bg-slate-50 px-3 py-2.5 border border-slate-200/70">
            <div className="text-xs font-bold text-slate-900 truncate">{profile?.full_name || profile?.email}</div>
            <div className="text-[11px] text-slate-500">{ROLE_LABELS[role]}</div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer (pełne menu 8 pozycji) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setDrawerOpen(false)} />
          <div className="relative bg-white w-72 max-w-[82vw] h-full flex flex-col shadow-2xl">
            <div className="px-4 py-4 border-b border-slate-100 flex items-center justify-between safe-top">
              <div className="font-extrabold text-slate-900">MagazynDuo</div>
              <button onClick={() => setDrawerOpen(false)} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold ${
                        isActive ? 'bg-brand-700 text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-100 safe-bottom">
              <div className="text-xs font-bold text-slate-900 truncate">{profile?.full_name || profile?.email}</div>
              <div className="text-[11px] text-slate-500">{ROLE_LABELS[role]}</div>
            </div>
          </div>
        </div>
      )}

      {/* Główna kolumna */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Mobilny top bar */}
        <header className="lg:hidden sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 py-3 flex items-center justify-between safe-top">
          <div className="flex items-center gap-2.5 min-w-0">
            <button onClick={() => setDrawerOpen(true)} className="p-2 -ml-2 rounded-xl hover:bg-slate-100 text-slate-700" aria-label="Menu">
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-bold text-slate-900 truncate text-base">{currentLabel}</h1>
          </div>
          <button
            onClick={() => navigate('/znajdz')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 text-white px-3 py-2 text-xs font-bold active:scale-95"
          >
            <Search className="w-4 h-4" />
            Znajdź
          </button>
        </header>

        <OfflineBanner />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-10 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Dolny pasek nawigacji mobilnej (wygodna obsługa jedną ręką na iPhonie) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 px-2 pt-2 safe-bottom flex items-center justify-around">
        <NavLink to="/" end className={({ isActive }) => `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[11px] font-semibold ${isActive ? 'text-brand-700' : 'text-slate-500'}`}>
          <Home className="w-5 h-5" />
          <span>Start</span>
        </NavLink>
        <NavLink to="/paczki" className={({ isActive }) => `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[11px] font-semibold ${isActive ? 'text-brand-700' : 'text-slate-500'}`}>
          <Box className="w-5 h-5" />
          <span>Paczki</span>
        </NavLink>
        <NavLink
          to="/znajdz"
          className="flex flex-col items-center justify-center -mt-6 w-14 h-14 rounded-2xl bg-brand-700 text-white shadow-fab active:scale-95 transition"
          aria-label="Znajdź przedmiot"
        >
          <Search className="w-6 h-6" />
        </NavLink>
        <NavLink to="/dodaj" className={({ isActive }) => `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[11px] font-semibold ${isActive ? 'text-brand-700' : 'text-slate-500'}`}>
          <Plus className="w-5 h-5" />
          <span>Dodaj</span>
        </NavLink>
        <NavLink to="/skanuj" className={({ isActive }) => `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[11px] font-semibold ${isActive ? 'text-brand-700' : 'text-slate-500'}`}>
          <QrCode className="w-5 h-5" />
          <span>QR</span>
        </NavLink>
      </nav>

      {/* Toast powiadomienia */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md no-print">
          <div
            className={`rounded-2xl px-4 py-3 shadow-xl border flex items-center gap-2.5 text-sm font-semibold ${
              toast.type === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : toast.type === 'error'
                  ? 'bg-rose-900 text-white border-rose-700'
                  : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
            ) : toast.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
            ) : (
              <Info className="w-4 h-4 shrink-0 text-sky-300" />
            )}
            <span className="flex-1">{toast.message}</span>
            <button onClick={clearToast} className="text-white/70 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <SyncConflictModal />
    </div>
  );
};
