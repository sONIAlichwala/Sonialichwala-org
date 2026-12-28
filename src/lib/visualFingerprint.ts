/**
 * Kompresja zdjęć z iPhone'a / aparatów mobilnych oraz wyznaczanie lokalnego
 * 64-wymiarowego deskryptora wizualnego (histogram HSV + siatka luminancji + krawędzie Sobela).
 *
 * UWAGA: Deskryptor lokalny jest drugorzędnym narzędziem porównawczym używanym wyłącznie
 * wtedy, gdy klucz AI do prawdziwych embeddingów CLIP nie jest jeszcze skonfigurowany.
 */

export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<{ blob: Blob; base64: string; mimeType: string }> {
  const bitmap = await loadImageBitmap(file);
  const { width, height } = bitmap;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Nie udało się przetworzyć zdjęcia w przeglądarce.');

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Błąd kompresji obrazu.'))),
      'image/jpeg',
      quality
    );
  });

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] || '';

  if ('close' in bitmap && typeof bitmap.close === 'function') {
    bitmap.close();
  }

  return { blob, base64, mimeType: 'image/jpeg' };
}

async function loadImageBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fallback dla części formatów iOS Safari
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Nie udało się odczytać zdjęcia. Spróbuj wybrać JPG lub PNG.'));
    };
    img.src = url;
  });
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

export function computeFingerprintFromPixels(
  data: Uint8ClampedArray,
  size: number
): number[] {
  const totalPixels = size * size;
  // 24 koszyki Hue (15°), 8 Saturation, 8 Value = 40
  const hueHist = new Array<number>(24).fill(0);
  const satHist = new Array<number>(8).fill(0);
  const valHist = new Array<number>(8).fill(0);
  // Siatka luminancji 4x4 = 16
  const lumGrid = new Array<number>(16).fill(0);
  const lumCounts = new Array<number>(16).fill(0);
  // 8 kierunków gradientu (krawędzie Sobela) = 8
  const edgeHist = new Array<number>(8).fill(0);
  const lumMap = new Float32Array(totalPixels);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const [h, s, v] = rgbToHsv(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lumMap[y * size + x] = lum / 255;

      const hBin = Math.min(23, Math.floor(h / 15));
      const sBin = Math.min(7, Math.floor(s * 8));
      const vBin = Math.min(7, Math.floor(v * 8));
      // Zwiększamy wagę Hue dla nasyconych pikseli
      hueHist[hBin] += 0.25 + s * 0.75;
      satHist[sBin] += 1;
      valHist[vBin] += 1;

      const gx = Math.min(3, Math.floor((x / size) * 4));
      const gy = Math.min(3, Math.floor((y / size) * 4));
      lumGrid[gy * 4 + gx] += lum / 255;
      lumCounts[gy * 4 + gx] += 1;
    }
  }

  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const tl = lumMap[(y - 1) * size + (x - 1)];
      const t = lumMap[(y - 1) * size + x];
      const tr = lumMap[(y - 1) * size + (x + 1)];
      const l = lumMap[y * size + (x - 1)];
      const r = lumMap[y * size + (x + 1)];
      const bl = lumMap[(y + 1) * size + (x - 1)];
      const bt = lumMap[(y + 1) * size + x];
      const br = lumMap[(y + 1) * size + (x + 1)];
      const gx = -tl - 2 * l - bl + tr + 2 * r + br;
      const gy = -tl - 2 * t - tr + bl + 2 * bt + br;
      const mag = Math.sqrt(gx * gx + gy * gy);
      if (mag > 0.05) {
        let angle = (Math.atan2(gy, gx) * 180) / Math.PI;
        if (angle < 0) angle += 180;
        const bin = Math.min(7, Math.floor(angle / 22.5));
        edgeHist[bin] += mag;
      }
    }
  }

  const normalizeBlock = (arr: number[], weight = 1) => {
    const sum = Math.sqrt(arr.reduce((s, v) => s + v * v, 0));
    if (!sum) return arr.map(() => 0);
    return arr.map((v) => (v / sum) * weight);
  };

  const gridVals = lumGrid.map((v, i) => (lumCounts[i] ? v / lumCounts[i] : 0));

  const combined = [
    ...normalizeBlock(hueHist, 1.4),
    ...normalizeBlock(satHist, 0.8),
    ...normalizeBlock(valHist, 0.8),
    ...normalizeBlock(gridVals, 1.0),
    ...normalizeBlock(edgeHist, 1.2),
  ];

  return normalizeBlock(combined, 1).map((v) => Math.round(v * 10000) / 10000);
}

export async function extractVisualFingerprint(file: File): Promise<number[]> {
  const bitmap = await loadImageBitmap(file);
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Nie udało się wygenerować deskryptora obrazu.');
  ctx.drawImage(bitmap, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size);
  if ('close' in bitmap && typeof bitmap.close === 'function') {
    bitmap.close();
  }
  return computeFingerprintFromPixels(imgData.data, size);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
