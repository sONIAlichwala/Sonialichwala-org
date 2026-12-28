import QRCode from 'qrcode';
import { getQrBaseUrl } from './config';
import { WAREHOUSE_LABELS } from './text';
import type { Box, Location, WarehouseCode } from '../types/database';
import { formatLocationLabel } from './text';

export function buildBoxQrUrl(boxNumber: number): string {
  return `${getQrBaseUrl()}/paczka/${boxNumber}`;
}

export async function generateQrDataUrl(text: string, size = 400): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

/** Generuje gotowy plik PNG etykiety do druku lub zapisania w telefonie */
export async function generatePrintableLabelPng(
  box: Box,
  warehouseCode: WarehouseCode,
  location?: Location | null
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 560;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Brak obsługi canvas w przeglądarce.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 900, 560);

  // Ramka
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 860, 520);

  // Pasek nagłówka
  ctx.fillStyle = warehouseCode === 'sales' ? '#c2410c' : '#0f766e';
  ctx.fillRect(20, 20, 860, 74);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`MAGAZYNDUO • ${WAREHOUSE_LABELS[warehouseCode].toUpperCase()}`, 48, 68);

  // QR kod po lewej
  const qrUrl = buildBoxQrUrl(box.box_number);
  const qrImgSrc = await generateQrDataUrl(qrUrl, 360);
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = qrImgSrc;
  });
  ctx.drawImage(qrImg, 54, 128, 340, 340);

  // Tekst po prawej
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('PACZKA NUMER', 430, 175);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 96px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`#${box.box_number}`, 426, 268);

  ctx.font = 'bold 32px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#0f172a';
  wrapText(ctx, box.name, 430, 328, 415, 38, 2);

  const locStr = formatLocationLabel(location);
  if (locStr) {
    ctx.font = '24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#334155';
    wrapText(ctx, locStr, 430, 422, 415, 30, 2);
  }

  ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText('Zeskanuj kod QR telefonem, aby sprawdzić zawartość', 54, 508);

  return canvas.toDataURL('image/png');
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
) {
  const words = text.split(' ');
  let line = '';
  let lineIndex = 0;

  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      line = words[i];
      lineIndex++;
      if (lineIndex >= maxLines - 1) {
        const rest = words.slice(i + 1).join(' ');
        const finalLine = rest ? `${line} ${rest}` : line;
        ctx.fillText(finalLine.length > 34 ? `${finalLine.slice(0, 31)}...` : finalLine, x, y + lineIndex * lineHeight);
        return;
      }
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lineIndex * lineHeight);
  }
}

/** Wyodrębnia numer paczki z tekstu QR (URL lub same cyfry) */
export function parseBoxNumberFromQr(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  const match = trimmed.match(/\/(?:paczka|boxes)\/(\d+)/i);
  if (match && match[1]) {
    const n = Number(match[1]);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}
