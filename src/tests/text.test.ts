import { describe, expect, it } from 'vitest';
import { fuzzyMatchText, normalizePl, formatCurrencyPLN, formatLocationLabel } from '../lib/text';
import { parseBoxNumberFromQr } from '../lib/labels';

describe('normalizePl & fuzzyMatchText', () => {
  it('usuwa polskie znaki diakrytyczne i wielkie litery', () => {
    expect(normalizePl('Przedłużacz  Żółty  Łódź')).toBe('przedluzacz zolty lodz');
  });

  it('toleruje literówki przy wyszukiwaniu', () => {
    expect(fuzzyMatchText('Przedłużacz 5 m czarny', 'przedluzac')).toBe(true);
    expect(fuzzyMatchText('Wiertarka Bosch GSB 13', 'wiertaka bosch')).toBe(true);
    expect(fuzzyMatchText('Kabel HDMI 2 m', 'mikrofala')).toBe(false);
  });

  it('formatuje cenę w PLN i etykietę lokalizacji', () => {
    expect(formatCurrencyPLN(null)).toBe('—');
    expect(formatCurrencyPLN(189)).toContain('189');
    expect(
      formatLocationLabel({
        id: '1', warehouse_id: 'w', room: 'Magazyn A', rack: '3', shelf: '2',
        position: 'Lewa', custom_label: null, description: null, created_by: null, created_at: '', updated_at: '',
      })
    ).toBe('Pom: Magazyn A • Regał 3 • Półka 2 • Lewa');
  });

  it('wyodrębnia numer paczki z kodu QR lub czystej liczby', () => {
    expect(parseBoxNumberFromQr('1001')).toBe(1001);
    expect(parseBoxNumberFromQr('https://app.example.com/paczka/1042')).toBe(1042);
    expect(parseBoxNumberFromQr('https://app.example.com/boxes/1007')).toBe(1007);
    expect(parseBoxNumberFromQr('niepoprawny-tekst')).toBeNull();
  });
});
