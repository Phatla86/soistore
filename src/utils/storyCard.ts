import type { Product } from '../types';
import { formatVND } from './commerce';
import { extractGsmFromMaterial } from './features';

export interface StoryCardOptions {
  product: Product;
  brandName: string;
  selectedColor?: string;
  referralCode?: string;
  siteUrl?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : `${last}…`;
  }
  return lines;
}

function loadImageCorsSafe(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export async function downloadStoryCardPng(options: StoryCardOptions): Promise<boolean> {
  const { product, brandName, selectedColor, referralCode, siteUrl } = options;
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // Background
  ctx.fillStyle = '#141413';
  ctx.fillRect(0, 0, W, H);

  // Subtle editorial grid accent
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 2;
  for (let x = 90; x < W; x += 90) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 90; y < H; y += 90) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Acid top strip
  ctx.fillStyle = '#D9FF00';
  ctx.fillRect(0, 0, W, 18);

  // Brand Header
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.fillText((brandName || 'SỢI STORE').toUpperCase(), 72, 118);

  ctx.fillStyle = '#D9FF00';
  ctx.font = '700 24px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('OUTFIT DROP · 9:16 STORY CARD', 72, 160);

  // Badge pill top right
  drawRoundedRect(ctx, W - 260, 78, 188, 56, 28);
  ctx.fillStyle = '#1D4ED8';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(product.sku || 'NEW DROP', W - 166, 115);
  ctx.textAlign = 'left';

  // Main product card frame
  const cardX = 72;
  const cardY = 220;
  const cardW = W - 144;
  const cardH = 1120;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = '#F7F7F5';
  ctx.fill();
  ctx.clip();

  const img = await loadImageCorsSafe(product.imageUrl);
  if (img) {
    const imgRatio = img.width / Math.max(1, img.height);
    const boxRatio = cardW / cardH;
    let drawW = cardW;
    let drawH = cardH;
    let offX = cardX;
    let offY = cardY;
    if (imgRatio > boxRatio) {
      drawH = cardH;
      drawW = cardH * imgRatio;
      offX = cardX - (drawW - cardW) / 2;
    } else {
      drawW = cardW;
      drawH = cardW / imgRatio;
      offY = cardY - (drawH - cardH) / 2;
    }
    ctx.drawImage(img, offX, offY, drawW, drawH);
  } else {
    // Clean minimalist tee fallback illustration
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
    grad.addColorStop(0, '#E4E4E0');
    grad.addColorStop(1, '#D4D4CE');
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, cardH);

    ctx.fillStyle = '#141413';
    ctx.font = '800 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((brandName || 'SỢI').toUpperCase(), W / 2, cardY + cardH / 2 - 20);
    ctx.fillStyle = '#52525B';
    ctx.font = '600 34px system-ui, sans-serif';
    ctx.fillText(product.fit || 'Heavyweight Cotton', W / 2, cardY + cardH / 2 + 48);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  // GSM / Fit chips overlaid at bottom of image
  const gsm = extractGsmFromMaterial(product.material);
  const chipLabels = [
    gsm ? `${gsm}GSM COTTON` : 'COTTON DÀY DẶN',
    (product.fit || 'Boxy Fit').toUpperCase(),
    selectedColor ? selectedColor.toUpperCase() : '',
  ].filter(Boolean);

  let chipX = cardX + 32;
  const chipY = cardY + cardH - 86;
  ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
  for (const label of chipLabels) {
    const w = ctx.measureText(label).width + 36;
    drawRoundedRect(ctx, chipX, chipY, w, 52, 14);
    ctx.fillStyle = 'rgba(20,20,19,0.88)';
    ctx.fill();
    ctx.fillStyle = '#D9FF00';
    ctx.fillText(label, chipX + 18, chipY + 34);
    chipX += w + 14;
  }

  // Bottom details block
  const infoY = 1418;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 54px system-ui, -apple-system, sans-serif';
  const titleLines = wrapText(ctx, product.name, W - 144, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 72, infoY + idx * 66);
  });

  const priceY = infoY + titleLines.length * 66 + 44;
  ctx.fillStyle = '#D9FF00';
  ctx.font = '900 74px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(formatVND(product.price), 72, priceY);

  if (product.compareAtPrice && product.compareAtPrice > product.price) {
    const priceW = ctx.measureText(formatVND(product.price)).width;
    const oldText = formatVND(product.compareAtPrice);
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = '600 38px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(oldText, 72 + priceW + 28, priceY - 10);
    const oldW = ctx.measureText(oldText).width;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(72 + priceW + 24, priceY - 22);
    ctx.lineTo(72 + priceW + 32 + oldW, priceY - 22);
    ctx.stroke();
  }

  // Divider
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(72, 1690, W - 144, 2);

  // Footer CTA & referral
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText(
    referralCode ? `Nhập mã giới thiệu: ${referralCode}` : 'Đổi size miễn phí · Freeship đơn combo',
    72,
    1762,
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px ui-monospace, SFMono-Regular, monospace';
  const cleanSite = (siteUrl || (typeof window !== 'undefined' ? window.location.host : 'soistudio.vn'))
    .replace(/^https?:\/\//, '');
  ctx.fillText(cleanSite, 72, 1814);

  drawRoundedRect(ctx, W - 348, 1726, 276, 98, 22);
  ctx.fillStyle = '#D9FF00';
  ctx.fill();
  ctx.fillStyle = '#141413';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CHỐT ĐƠN NGAY', W - 210, 1785);
  ctx.textAlign = 'left';

  try {
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    const safeSku = (product.sku || product.id || 'story').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    a.href = dataUrl;
    a.download = `story-${safeSku}-9x16.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    return false;
  }
}
