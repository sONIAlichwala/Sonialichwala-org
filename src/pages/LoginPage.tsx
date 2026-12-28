import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured } from '../lib/config';
import { formatError } from '../lib/errors';

export const LoginPage: React.FC = () => {
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo || '/';

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="card max-w-lg w-full p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Wymagana konfiguracja Supabase</h1>
              <p className="text-xs text-slate-500">Nie wykryto zmiennych środowiskowych bazy danych</p>
            </div>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            Aby aplikacja łączyła się z prawdziwą bazą danych PostgreSQL, autoryzacją użytkowników i magazynem zdjęć,
            skopiuj plik <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">.env.example</code> jako{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">.env</code> i uzupełnij:
          </p>
          <pre className="bg-slate-900 text-slate-100 text-xs p-3.5 rounded-xl overflow-x-auto">
{`VITE_SUPABASE_URL=https://TWOJ-PROJEKT.supabase.co
VITE_SUPABASE_ANON_KEY=TWOJ_KLUCZ_ANON`}
          </pre>
          <p className="text-xs text-slate-500">
            Pełna instrukcja znajduje się w pliku <strong>docs/SUPABASE_SETUP.md</strong>. Po zapisaniu pliku uruchom ponownie aplikację.
          </p>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        navigate(returnTo, { replace: true });
      } else {
        const res = await signUp(email, password, fullName);
        if (res.needsEmailConfirm) {
          setInfo('Konto utworzone. Sprawdź swoją skrzynkę e-mail i kliknij link potwierdzający, aby się zalogować.');
          setMode('login');
        } else {
          navigate(returnTo, { replace: true });
        }
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50/70 via-slate-50 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-brand-700 text-white flex items-center justify-center text-2xl font-black shadow-fab">
            M
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">MagazynDuo</h1>
          <p className="text-sm text-slate-500">Inteligentne zarządzanie magazynem ogólnym i sprzedażowym</p>
        </div>

        <div className="card p-6">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); setInfo(null); }}
              className={`py-2 rounded-lg text-sm font-semibold transition ${mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              Logowanie
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); setInfo(null); }}
              className={`py-2 rounded-lg text-sm font-semibold transition ${mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              Nowe konto
            </button>
          </div>

          {returnTo.startsWith('/paczka/') && (
            <div className="mb-4 rounded-xl bg-brand-50 border border-brand-200 px-3 py-2 text-xs text-brand-900 font-medium">
              Po zalogowaniu zostaniesz od razu przeniesiony do zeskanowanej paczki.
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs font-medium text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs font-medium text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="label">Imię / nazwa użytkownika</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    className="input pl-10"
                    placeholder="np. Anna Kowalska"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="label">Adres e-mail</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  autoComplete="email"
                  className="input pl-10"
                  placeholder="twoj@email.pl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="label">Hasło</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={6}
                  className="input pl-10"
                  placeholder="Minimum 6 znaków"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full py-3.5 text-base">
              {loading ? 'Łączenie...' : mode === 'login' ? 'Zaloguj się' : 'Utwórz konto'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-brand-700 shrink-0" />
            <span>
              Pierwsze konto utworzone w nowej bazie automatycznie staje się Administratorem. Kolejni użytkownicy otrzymują rolę z zaproszenia lub domyślną rolę Obserwatora.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
