import type { Box, BoxSuggestion, Category, Item, WarehouseCode } from '../types/database';
import { normalizePl, tokenizePl } from './text';

export interface CategorySuggestion {
  category: Category;
  confidence: number;
  matchedKeyword: string;
}

/**
 * Sugeruje kategorię na podstawie nazwy i opisu przedmiotu oraz słów kluczowych kategorii.
 * Nie narzuca wyboru — użytkownik może ją zmienić, usunąć lub zostawić puste.
 */
export function suggestCategories(
  name: string,
  description: string,
  categories: Category[]
): CategorySuggestion[] {
  const fullText = normalizePl(`${name} ${description}`);
  if (fullText.length < 2) return [];

  const tokens = tokenizePl(fullText);
  const matches: CategorySuggestion[] = [];

  for (const cat of categories) {
    if (cat.slug === 'inne') continue;
    let bestScore = 0;
    let matchedKeyword = '';

    for (const rawKw of cat.keywords || []) {
      const kw = normalizePl(rawKw);
      if (!kw) continue;
      if (fullText.includes(kw)) {
        const s = kw.length >= 6 ? 0.95 : 0.85;
        if (s > bestScore) {
          bestScore = s;
          matchedKeyword = rawKw;
        }
      } else {
        // Rdzeń (np. "przedluz" pasuje do "przedłużacze", "wiertar" do "wiertarki")
        const stem = kw.slice(0, Math.max(4, kw.length - 2));
        if (stem.length >= 4 && tokens.some((t) => t.startsWith(stem) || stem.startsWith(t.slice(0, 5)))) {
          if (0.7 > bestScore) {
            bestScore = 0.7;
            matchedKeyword = rawKw;
          }
        }
      }
    }

    const catNameNorm = normalizePl(cat.name);
    if (catNameNorm.length >= 4 && fullText.includes(catNameNorm)) {
      bestScore = Math.max(bestScore, 0.98);
      matchedKeyword = cat.name;
    }

    if (bestScore >= 0.7) {
      matches.push({ category: cat, confidence: bestScore, matchedKeyword });
    }
  }

  return matches.sort((a, b) => b.confidence - a.confidence).slice(0, 3);
}

/**
 * Lokalna wyszukiwarka podobnych paczek (używana offline i jako błyskawiczny podgląd).
 * Np. "Przedłużacz 1,5 m" wykryje paczki zawierające "Przedłużacz 3 m", "5 m", "10 m".
 */
export function suggestBoxesLocally(
  itemName: string,
  description: string,
  warehouseId: string,
  warehouseCode: WarehouseCode,
  categoryId: string | null,
  boxes: Box[],
  items: Item[]
): BoxSuggestion[] {
  const normName = normalizePl(itemName);
  if (normName.length < 2) return [];

  const tokens = tokenizePl(normName).filter((t) => !/^\d+$/.test(t) && t !== 'cm' && t !== 'mm' && t !== 'm');
  const fullTokens = new Set([...tokens, ...tokenizePl(description || '')]);

  const primaryWord = tokens[0] || '';
  const primaryStem = primaryWord.length >= 5 ? primaryWord.slice(0, Math.max(4, primaryWord.length - 2)) : primaryWord;

  const boxById = new Map<string, Box>();
  for (const b of boxes) {
    if (b.warehouse_id === warehouseId && b.status !== 'archived') {
      boxById.set(b.id, b);
    }
  }

  const grouped = new Map<string, { score: number; matchedItems: Set<string>; sameName: boolean }>();

  for (const item of items) {
    if (!item.box_id || item.warehouse_id !== warehouseId) continue;
    const box = boxById.get(item.box_id);
    if (!box) continue;

    const itemNorm = normalizePl(item.name);
    let score = 0;
    let sameName = false;

    if (primaryStem.length >= 3 && itemNorm.includes(primaryStem)) {
      score += 2.2;
      sameName = true;
    }

    const itemTokens = tokenizePl(item.name);
    let shared = 0;
    for (const t of itemTokens) {
      if (t.length >= 3 && fullTokens.has(t)) shared++;
    }
    score += shared * 0.65;

    if (categoryId && item.category_id === categoryId) {
      score += 0.6;
    }

    if (score >= 0.6) {
      const existing = grouped.get(box.id) || { score: 0, matchedItems: new Set<string>(), sameName: false };
      existing.score = Math.max(existing.score, score) + 0.12;
      existing.matchedItems.add(item.name);
      existing.sameName = existing.sameName || sameName;
      grouped.set(box.id, existing);
    }
  }

  const results: BoxSuggestion[] = [];
  for (const [boxId, info] of grouped.entries()) {
    const box = boxById.get(boxId)!;
    results.push({
      box_id: box.id,
      box_number: box.box_number,
      box_name: box.name,
      box_status: box.status,
      warehouse_code: warehouseCode,
      score: Math.round(info.score * 100) / 100,
      matched_items: Array.from(info.matchedItems).slice(0, 4),
      reason: info.sameName
        ? 'W tej paczce znajdują się inne podobne przedmioty'
        : 'Ta paczka zawiera przedmioty z tej samej kategorii',
    });
  }

  return results
    .sort((a, b) => {
      if (a.box_status === 'open' && b.box_status !== 'open') return -1;
      if (a.box_status !== 'open' && b.box_status === 'open') return 1;
      return b.score - a.score;
    })
    .slice(0, 5);
}
