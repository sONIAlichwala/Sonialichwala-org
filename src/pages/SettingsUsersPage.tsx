import React, { useEffect, useState } from 'react';
import {
  LogOut,
  MapPin,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Copy,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useWarehouseData } from '../hooks/useWarehouseData';
import {
  deleteLocation,
  fetchProfilesAndInvites,
  inviteUserByEmail,
  reindexPhotoEmbeddings,
  updateUserRole,
} from '../lib/api';
import { formatError } from '../lib/errors';
import { formatLocationLabel, ROLE_LABELS, WAREHOUSE_LABELS } from '../lib/text';
import type { Invitation, Profile, UserRole } from '../types/database';

export const SettingsUsersPage: React.FC = () => {
  const { profile, role, isAdmin, signOut } = useAuth();
  const {
    locations,
    getWarehouseCode,
    pendingCount,
    lastSyncedAt,
    syncNow,
    refresh,
    showToast,
  } = useWarehouseData();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('editor');
  const [inviting, setInviting] = useState(false);
  const [reindexing, setReindexing] = useState(false);

  const loadUsers = async () => {
    if (!isAdmin) return;
    try {
      const res = await fetchProfilesAndInvites();
      setProfiles(res.profiles);
      setInvitations(res.invitations);
    } catch (e) {
      showToast(formatError(e), 'error');
    }
  };

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await inviteUserByEmail(inviteEmail.trim(), inviteRole);
      if (res.email_sent) {
        showToast(`Wysłano zaproszenie na ${inviteEmail.trim()}.`, 'success');
      } else {
        showToast(
          `Zapisano zaproszenie w bazie (rola: ${ROLE_LABELS[inviteRole]}). E-mail nie został wysłany automatycznie (${res.email_error || 'brak SMTP'}). Nowy użytkownik może sam założyć konto pod tym adresem.`,
          'info'
        );
      }
      setInviteEmail('');
      await loadUsers();
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setInviting(false);
    }
  };

  const handleReindex = async () => {
    setReindexing(true);
    try {
      const res = await reindexPhotoEmbeddings();
      showToast(
        res.message || `Zindeksowano ${res.succeeded} z ${res.processed} zdjęć (błędów: ${res.failed}).`,
        res.failed > 0 ? 'info' : 'success'
      );
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message === 'EMBEDDING_PROVIDER_NOT_CONFIGURED') {
        showToast('Najpierw ustaw klucz JINA_API_KEY lub HUGGINGFACE_API_KEY w Supabase Edge Function Secrets.', 'error');
      } else {
        showToast(formatError(err), 'error');
      }
    } finally {
      setReindexing(false);
    }
  };

  const copyRegisterUrl = () => {
    navigator.clipboard?.writeText(`${window.location.origin}/login`);
    showToast('Skopiowano link do logowania/rejestracji.', 'success');
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Użytkownicy i ustawienia
        </h1>
        <p className="text-sm text-slate-500">Konto, uprawnienia, lokalizacje, AI i synchronizacja</p>
      </div>

      {/* Twoje konto */}
      <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-bold uppercase text-slate-500">Zalogowany użytkownik</div>
          <div className="text-lg font-extrabold text-slate-900">{profile?.full_name || profile?.email}</div>
          <div className="text-sm text-slate-500 flex items-center gap-2">
            <span>{profile?.email}</span>
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-800">
              <Shield className="w-3 h-3" /> {ROLE_LABELS[role]}
            </span>
          </div>
        </div>
        <button onClick={() => signOut()} className="btn-secondary text-rose-700 border-rose-200 hover:bg-rose-50">
          <LogOut className="w-4 h-4" /> Wyloguj się
        </button>
      </div>

      {/* Status synchronizacji i offline */}
      <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-700 space-y-1">
          <div className="font-bold text-slate-900">Synchronizacja danych</div>
          <div className="text-xs text-slate-500">
            Ostatnie pobranie z bazy: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString('pl-PL') : '—'} • Kolejka offline: <strong>{pendingCount}</strong>
          </div>
        </div>
        <button onClick={() => syncNow()} className="btn-secondary py-2 px-3 text-xs">
          <RefreshCw className="w-4 h-4" /> Synchronizuj teraz
        </button>
      </div>

      {/* Indeksowanie zdjęć AI (Admin) */}
      {isAdmin && (
        <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-md">
            <div className="font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-700" /> Wyszukiwanie wizualne AI (pgvector)
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Jeśli zdjęcia były dodane przed skonfigurowaniem klucza JINA / HuggingFace, uruchom reindeksację, aby wygenerować embeddingi CLIP (do 15 zdjęć na uruchomienie).
            </p>
          </div>
          <button onClick={handleReindex} disabled={reindexing} className="btn-primary py-2.5 px-4 text-xs">
            <Sparkles className="w-4 h-4" /> {reindexing ? 'Indeksowanie...' : 'Indeksuj zdjęcia AI'}
          </button>
        </div>
      )}

      {/* Zarządzanie użytkownikami (tylko Admin) */}
      {isAdmin && (
        <div className="card p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-brand-700" /> Zespół i zaproszenia
              </h2>
              <p className="text-xs text-slate-500">Wszyscy użytkownicy współdzielą oba magazyny w czasie rzeczywistym.</p>
            </div>
            <button onClick={copyRegisterUrl} className="btn-secondary py-1.5 px-3 text-xs">
              <Copy className="w-3.5 h-3.5" /> Kopiuj link logowania
            </button>
          </div>

          <form onSubmit={handleInvite} className="grid sm:grid-cols-4 gap-2.5">
            <input
              type="email"
              className="input sm:col-span-2"
              placeholder="email@wspolpracownik.pl"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
            <select className="input" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)}>
              <option value="admin">Administrator</option>
              <option value="editor">Edytor</option>
              <option value="viewer">Obserwator</option>
            </select>
            <button type="submit" disabled={inviting} className="btn-primary">
              {inviting ? 'Wysyłanie...' : 'Zaproś'}
            </button>
          </form>

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {profiles.map((p) => (
              <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{p.full_name || p.email}</div>
                  <div className="text-xs text-slate-500">{p.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    className="input py-1.5 px-2.5 text-xs w-auto"
                    value={p.role}
                    disabled={p.id === profile?.id}
                    onChange={async (e) => {
                      try {
                        await updateUserRole(p.id, e.target.value as UserRole, p.is_active);
                        await loadUsers();
                        showToast('Zaktualizowano rolę użytkownika.', 'success');
                      } catch (err) {
                        showToast(formatError(err), 'error');
                      }
                    }}
                  >
                    <option value="admin">Administrator</option>
                    <option value="editor">Edytor</option>
                    <option value="viewer">Obserwator</option>
                  </select>
                  <button
                    disabled={p.id === profile?.id}
                    onClick={async () => {
                      try {
                        await updateUserRole(p.id, p.role, !p.is_active);
                        await loadUsers();
                        showToast(p.is_active ? 'Dezaktywowano konto.' : 'Aktywowano konto.', 'info');
                      } catch (err) {
                        showToast(formatError(err), 'error');
                      }
                    }}
                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border disabled:opacity-40 ${
                      p.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'
                    }`}
                  >
                    {p.is_active ? 'Aktywny' : 'Zablokowany'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {invitations.filter((i) => !i.accepted_at).length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-bold uppercase text-slate-500">Oczekujące zaproszenia</div>
              {invitations
                .filter((i) => !i.accepted_at)
                .map((inv) => (
                  <div key={inv.id} className="text-xs flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">
                    <span>
                      <strong>{inv.email}</strong> • {ROLE_LABELS[inv.role]}
                    </span>
                    <span className="text-slate-500 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-500" /> Oczekuje na rejestrację
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Lokalizacje fizyczne */}
      <div className="card p-5 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2">
          <MapPin className="w-5 h-5 text-brand-700" /> Zdefiniowane lokalizacje fizyczne ({locations.length})
        </h2>
        <p className="text-xs text-slate-500">
          Nowe pomieszczenia, regały i półki możesz dodawać również bezpośrednio podczas dodawania przedmiotu lub tworzenia paczki.
        </p>
        {locations.length === 0 ? (
          <div className="text-xs text-slate-400">Brak zdefiniowanych lokalizacji.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {locations.map((loc) => (
              <div key={loc.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-semibold text-slate-800">{formatLocationLabel(loc)}</span>
                  <span className="text-xs text-slate-400 ml-2">({WAREHOUSE_LABELS[getWarehouseCode(loc.warehouse_id)]})</span>
                </div>
                {isAdmin && (
                  <button
                    onClick={async () => {
                      try {
                        await deleteLocation(loc.id);
                        await refresh();
                        showToast('Usunięto lokalizację.', 'info');
                      } catch (err) {
                        showToast(formatError(err), 'error');
                      }
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                    title="Usuń lokalizację"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
