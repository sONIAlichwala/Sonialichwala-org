export function formatError(err: unknown, fallback = 'Wystąpił nieoczekiwany błąd.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const anyErr = err as { message?: string; error_description?: string; details?: string; code?: string };
    const msg = anyErr.message || anyErr.error_description || '';
    if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('fetch')) {
      return 'Brak połączenia z serwerem. Sprawdź dostęp do internetu.';
    }
    if (msg.includes('Invalid login credentials')) {
      return 'Nieprawidłowy adres e-mail lub hasło.';
    }
    if (msg.includes('Email not confirmed')) {
      return 'Adres e-mail nie został jeszcze potwierdzony. Sprawdź skrzynkę pocztową.';
    }
    if (msg.includes('row-level security')) {
      return 'Brak uprawnień do wykonania tej operacji (ograniczenie roli użytkownika).';
    }
    if (msg.includes('duplicate key')) {
      return 'Taki rekord już istnieje w bazie danych.';
    }
    if (msg) return msg;
    if (anyErr.details) return anyErr.details;
  }
  return fallback;
}
