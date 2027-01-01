/**
 * Pure Canvas2D 9:16 Instagram Story exporter & Web Share helper.
 *
 * Zero external dependencies, zero html2canvas, zero external images -> no CORS taint.
 * Respects Instagram Story 9:16 safe zones:
 * - Top chrome starts at y >= 220px
 * - Horizontal content stays inside x = 72..1008px (936px width)
 * - Main content ends at y <= 1660px
 * - Brand + watermark footer sits at y = 1750..1820px
 */

import { formatDuration, formatDistance, formatPaceForUnit, formatSpeed } from './csv-parser.js';
import { MAX_VOLUME_DOTS, MAX_CALORIE_DOTS } from './analytics.js';
import { formatDeltaPill } from './story-cards.js';
import { createZipBlob } from './zip-writer.js';

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

const SAFE_LEFT = 72;
const SAFE_RIGHT = 1008;
const SAFE_WIDTH = SAFE_RIGHT - SAFE_LEFT; // 936
const SAFE_TOP = 224;
const CONTENT_TOP = 304;
const CONTENT_BOTTOM = 1660;
const FOOTER_CENTER_Y = 1785; // watermark sits strictly inside 1750..1820

const FONT_SANS = '"Space Grotesk", "Avenir Next", "Segoe UI", sans-serif';
const FONT_MONO = '"IBM Plex Mono", "SFMono-Regular", monospace';

const LIGHT_ACCENT_MAP = {
  '#58baa0': '#2e9077',
  '#68a8d8': '#2b6f9e',
  '#e1ad57': '#b57b1d',
  '#c9b8a3': '#7c6b55',
  '#86c28e': '#3f7d47',
  '#d99b66': '#a96830',
  '#b39ddb': '#6b4ca8',
  '#ee8a8a': '#c04848',
  '#afaaa2': '#5f5b55',
  '#9aa6a1': '#5c6662',
  '#d6ebe4': '#2e9077',
  '#f3f1ec': '#141414',
};

function getThemePalette(theme) {
  if (theme === 'light') {
    return {
      isDark: false,
      bg: '#e7e5e0',
      surface: '#f2f0eb',
      surfaceStrong: '#d8d4cd',
      text: '#141414',
      textMuted: '#5f5b55',
      textSubtle: '#66625c',
      border: '#d1cdc5',
      borderStrong: '#b5b0a6',
      accent: '#2e9077',
      success: '#2e9077',
      successBg: 'rgba(46, 144, 119, 0.14)',
      warning: '#b57b1d',
      warningBg: 'rgba(201, 146, 52, 0.14)',
      danger: '#c04848',
      dangerBg: 'rgba(212, 107, 107, 0.15)',
      barMuted: '#c5c0b7',
      trackBg: '#dcd7cf',
      ghostDot: 'rgba(95, 91, 85, 0.22)',
      shadowColor: 'rgba(130, 126, 118, 0.20)',
      highlightColor: 'rgba(255, 255, 255, 0.65)',
      boltColor: '#141414',
      kipchogeColor: '#757069',
      userAvgColor: '#4c9c87',
    };
  }
  return {
    isDark: true,
    bg: '#111111',
    surface: '#1a1a1a',
    surfaceStrong: '#090909',
    text: '#f3f1ec',
    textMuted: '#afaaa2',
    textSubtle: '#8e8a84',
    border: '#2a2a2a',
    borderStrong: '#444444',
    accent: '#58baa0',
    success: '#58baa0',
    successBg: 'rgba(88, 186, 160, 0.16)',
    warning: '#e1ad57',
    warningBg: 'rgba(225, 173, 87, 0.15)',
    danger: '#ee8a8a',
    dangerBg: 'rgba(238, 138, 138, 0.16)',
    barMuted: '#343434',
    trackBg: '#252525',
    ghostDot: 'rgba(175, 170, 162, 0.22)',
    shadowColor: 'rgba(0, 0, 0, 0.55)',
    highlightColor: 'rgba(255, 255, 255, 0.04)',
    boltColor: '#f3f1ec',
    kipchogeColor: '#afaaa2',
    userAvgColor: '#d6ebe4',
  };
}

function resolveAccent(hex, palette, lightOverride) {
  if (!hex) return palette.accent;
  if (palette.isDark) return hex;
  if (lightOverride) return lightOverride;
  const lower = String(hex).toLowerCase();
  return LIGHT_ACCENT_MAP[lower] || hex;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#58baa0').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(88, 186, 160, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

async function ensureFontsLoaded() {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    const loads = [
      document.fonts.load('700 64px "Space Grotesk"'),
      document.fonts.load('600 32px "Space Grotesk"'),
      document.fonts.load('500 24px "Space Grotesk"'),
      document.fonts.load('600 24px "IBM Plex Mono"'),
      document.fonts.load('500 20px "IBM Plex Mono"'),
    ];
    await Promise.allSettled(loads);
    if (document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Proceed cleanly with system fallback fonts if font loading fails.
  }
}

function setFont(ctx, weight, size, family = FONT_SANS) {
  ctx.font = `${weight} ${Math.round(size)}px ${family}`;
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPanel(ctx, x, y, w, h, r, palette, { inset = false, fill = null, borderColor = null, borderWidth = 2 } = {}) {
  ctx.save();
  if (!inset) {
    ctx.shadowColor = palette.shadowColor;
    ctx.shadowBlur = palette.isDark ? 26 : 22;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = palette.isDark ? 12 : 10;
  }
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill || (inset ? palette.surfaceStrong : palette.surface);
  ctx.fill();
  ctx.restore();

  if (borderWidth > 0) {
    ctx.save();
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.strokeStyle = borderColor || palette.border;
    ctx.lineWidth = borderWidth;
    ctx.stroke();
    ctx.restore();
  }
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ellipsis = '…';
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = str.slice(0, mid).trimEnd() + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? str.slice(0, lo).trimEnd() + ellipsis : ellipsis;
}

function wrapTextLines(ctx, text, maxWidth, maxLines = Infinity) {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const words = raw.split(' ');
  const lines = [];
  let current = '';

  const pushWordHardSplit = (word) => {
    let chunk = '';
    for (const ch of word) {
      if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
        lines.push(chunk);
        if (lines.length >= maxLines) return true;
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    current = chunk;
    return false;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        const lastIdx = lines.length - 1;
        lines[lastIdx] = truncateText(ctx, `${lines[lastIdx]} ${words.slice(i).join(' ')}`, maxWidth);
        return lines;
      }
      current = '';
    }
    if (ctx.measureText(word).width > maxWidth) {
      if (pushWordHardSplit(word)) {
        const lastIdx = lines.length - 1;
        lines[lastIdx] = truncateText(ctx, lines[lastIdx], maxWidth);
        return lines;
      }
    } else {
      current = word;
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      const lastIdx = lines.length - 1;
      lines[lastIdx] = truncateText(ctx, `${lines[lastIdx]} ${current}`, maxWidth);
    } else {
      lines.push(current);
    }
  }
  return lines;
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, { maxLines = Infinity, align = 'left' } = {}) {
  const lines = wrapTextLines(ctx, text, maxWidth, maxLines);
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, y + i * lineHeight);
  }
  return y + lines.length * lineHeight;
}

function fitFontSize(ctx, text, maxWidth, startSize, minSize, weight, family = FONT_SANS) {
  let size = startSize;
  while (size > minSize) {
    setFont(ctx, weight, size, family);
    if (ctx.measureText(String(text)).width <= maxWidth) return size;
    size -= 2;
  }
  setFont(ctx, weight, minSize, family);
  return minSize;
}

function measurePillWidth(ctx, text, padX = 20) {
  return Math.ceil(ctx.measureText(String(text)).width) + padX * 2;
}

function drawDeltaPill(ctx, text, x, y, dir, palette, { height = 44, fontSize = 21, alignRight = false, customColor = null, customBg = null } = {}) {
  setFont(ctx, 600, fontSize, FONT_MONO);
  const w = Math.min(SAFE_WIDTH, measurePillWidth(ctx, text, 22));
  const drawX = alignRight ? x - w : x;
  const color = customColor || (dir === 'up' ? palette.success : dir === 'down' ? palette.danger : palette.textMuted);
  const bg = customBg || (dir === 'up' ? palette.successBg : dir === 'down' ? palette.dangerBg : palette.trackBg);

  ctx.save();
  roundedRectPath(ctx, drawX, y, w, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(color, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, text, w - 24), drawX + w / 2, y + height / 2 + 1);
  ctx.restore();
  return w;
}

/**
 * Draw the Crossloop figure-8 logo mark using pure Canvas2D vector paths
 * matching website/assets/app_icon.svg.
 */
function drawCrossloopLogo(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 1024;
  ctx.scale(scale, scale);

  // Rounded dark squircle base
  roundedRectPath(ctx, 0, 0, 1024, 1024, 230);
  ctx.fillStyle = '#242927';
  ctx.fill();
  ctx.clip();

  const buildFigure8Path = () => {
    ctx.beginPath();
    ctx.moveTo(512, 512);
    ctx.lineTo(328.96, 512);
    // Bottom-left loop: from (328.96,512) CCW around center (328.96,695.04)?
    // Exact SVG arc: A 183.04,183.04 0 1 0 512,695.04 -> center (328.96, 695.04)?
    // Check: center is (328.96, 512 + 183.04) = (328.96, 695.04), wait:
    // Start (328.96, 512) to End (512, 695.04), r=183.04, large-arc=1, sweep=0 -> center (328.96, 695.04), angle -pi/2 -> 0 CCW (270 deg)
    ctx.arc(328.96, 695.04, 183.04, -Math.PI / 2, 0, true);
    ctx.lineTo(512, 328.96);
    // Top-right loop: Start (512, 328.96) to End (695.04, 512), r=183.04, large-arc=1, sweep=1 -> center (695.04, 328.96), angle pi -> pi/2 CW (270 deg)
    ctx.arc(695.04, 328.96, 183.04, Math.PI, Math.PI / 2, false);
    ctx.closePath();
  };

  // Base muted loop ribbon (bottom-left to top-right gradient feel)
  ctx.lineWidth = 128;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';

  const grad = ctx.createLinearGradient(220, 820, 820, 220);
  grad.addColorStop(0.0, '#7E8E88');
  grad.addColorStop(0.45, '#D6EBE4');
  grad.addColorStop(0.55, '#92A8A0');
  grad.addColorStop(1.0, '#D6EBE4');
  buildFigure8Path();
  ctx.strokeStyle = grad;
  ctx.stroke();

  // Back horizontal corridor with subtle cast shadows beside the front crossing
  ctx.save();
  ctx.fillStyle = '#7E8E88';
  ctx.fillRect(329, 448, 366, 128);

  const shL = ctx.createLinearGradient(448, 0, 364, 0);
  shL.addColorStop(0, 'rgba(11, 14, 13, 0.72)');
  shL.addColorStop(1, 'rgba(11, 14, 13, 0)');
  ctx.fillStyle = shL;
  ctx.fillRect(364, 448, 84, 128);

  const shR = ctx.createLinearGradient(576, 0, 660, 0);
  shR.addColorStop(0, 'rgba(11, 14, 13, 0.72)');
  shR.addColorStop(1, 'rgba(11, 14, 13, 0)');
  ctx.fillStyle = shR;
  ctx.fillRect(576, 448, 84, 128);
  ctx.restore();

  // Bright front vertical corridor crossing cleanly over the horizontal bar
  ctx.fillStyle = '#D6EBE4';
  ctx.fillRect(448, 329, 128, 366);

  ctx.restore();
}

function drawBackground(ctx, palette, accent) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // Subtle ambient glow from the card's accent at the top edge
  const topGlow = ctx.createRadialGradient(
    STORY_WIDTH * 0.5,
    180,
    40,
    STORY_WIDTH * 0.5,
    240,
    760,
  );
  topGlow.addColorStop(0, hexToRgba(accent, palette.isDark ? 0.14 : 0.10));
  topGlow.addColorStop(1, hexToRgba(accent, 0));
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, STORY_WIDTH, 1100);

  // Very subtle bottom vignette for depth
  const bottomGlow = ctx.createRadialGradient(
    STORY_WIDTH * 0.5,
    STORY_HEIGHT - 120,
    30,
    STORY_WIDTH * 0.5,
    STORY_HEIGHT - 120,
    680,
  );
  bottomGlow.addColorStop(0, palette.isDark ? 'rgba(0,0,0,0.45)' : 'rgba(140,136,128,0.12)');
  bottomGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 1100, STORY_WIDTH, 820);

  // Crisp subtle inner framing border (outside safe zone for elegance)
  ctx.save();
  roundedRectPath(ctx, 28, 28, STORY_WIDTH - 56, STORY_HEIGHT - 56, 44);
  ctx.strokeStyle = palette.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,20,0.06)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawChromeTop(ctx, yearLabel, kicker, accent, palette) {
  // Left kicker pill with accent dot
  setFont(ctx, 600, 22, FONT_MONO);
  const label = String(kicker || 'G-WRAPPED · UNOFFICIAL').toUpperCase();
  const maxKickerW = SAFE_WIDTH - 260;
  const trimmedKicker = truncateText(ctx, label, maxKickerW - 56);
  const pillW = Math.min(maxKickerW, ctx.measureText(trimmedKicker).width + 66);
  const pillH = 52;

  ctx.save();
  roundedRectPath(ctx, SAFE_LEFT, SAFE_TOP, pillW, pillH, pillH / 2);
  ctx.fillStyle = hexToRgba(accent, palette.isDark ? 0.14 : 0.12);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(accent, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Leading dot
  ctx.beginPath();
  ctx.arc(SAFE_LEFT + 26, SAFE_TOP + pillH / 2, 7, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(trimmedKicker, SAFE_LEFT + 44, SAFE_TOP + pillH / 2 + 1);
  ctx.restore();

  // Right year badge
  ctx.save();
  setFont(ctx, 600, 24, FONT_MONO);
  const yrStr = String(yearLabel ?? '');
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(yrStr, SAFE_RIGHT, SAFE_TOP + pillH / 2 + 1);
  ctx.restore();
}

function drawChromeFooter(ctx, palette) {
  // Subtle hairline separator well below main content (1660) and above footer (1750)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(SAFE_LEFT, 1718);
  ctx.lineTo(SAFE_RIGHT, 1718);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Logo + brand name on the left, strictly inside y = 1750..1820
  const logoSize = 46;
  const logoY = FOOTER_CENTER_Y - logoSize / 2; // 1762..1808
  drawCrossloopLogo(ctx, SAFE_LEFT, logoY, logoSize);

  ctx.save();
  setFont(ctx, 700, 28, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CROSSLOOP', SAFE_LEFT + logoSize + 18, FOOTER_CENTER_Y + 1);

  // Subtle watermark URL on the right
  setFont(ctx, 500, 24, FONT_MONO);
  ctx.fillStyle = palette.textSubtle;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('crossloop.app/g-wrapped', SAFE_RIGHT, FOOTER_CENTER_Y + 1);
  ctx.restore();
}

function drawKpiTile(ctx, x, y, w, h, label, value, sub, palette, { accent = null, deltaPill = null, valueSize = 54 } = {}) {
  drawPanel(ctx, x, y, w, h, 26, palette);
  const padX = 28;
  const innerW = w - padX * 2;

  ctx.save();
  setFont(ctx, 600, 20, FONT_MONO);
  ctx.fillStyle = palette.textSubtle;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(truncateText(ctx, String(label).toUpperCase(), innerW), x + padX, y + 28);

  const fitSize = fitFontSize(ctx, value, innerW, valueSize, 32, 700, FONT_SANS);
  setFont(ctx, 700, fitSize, FONT_SANS);
  ctx.fillStyle = accent || palette.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const valY = y + 66;
  ctx.fillText(truncateText(ctx, value, innerW), x + padX, valY);
  ctx.restore();

  if (deltaPill) {
    drawDeltaPill(ctx, deltaPill.text, x + padX, y + h - 66, deltaPill.dir, palette, { height: 40, fontSize: 19 });
  } else if (sub) {
    ctx.save();
    setFont(ctx, 500, 22, FONT_MONO);
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(truncateText(ctx, sub, innerW), x + padX, y + h - 26);
    ctx.restore();
  }
}

function computeDotGrid(count, availW, availH, { minCols = 6, maxCols = 24, maxRadius = 18 } = {}) {
  if (count <= 0) {
    return { cols: 1, rows: 1, radius: 10, step: 28, gridW: 28, gridH: 28 };
  }
  let best = null;
  for (let cols = minCols; cols <= maxCols; cols++) {
    const rows = Math.ceil(count / cols);
    const cellW = availW / cols;
    const cellH = availH / rows;
    const step = Math.min(cellW, cellH);
    const radius = Math.min(maxRadius, step * 0.37);
    if (!best || radius > best.radius) {
      best = {
        cols,
        rows,
        radius,
        step,
        gridW: cols * step,
        gridH: rows * step,
      };
    }
  }
  return best;
}

function sportCheekyLine(sport, year, prevYear) {
  if (sport.key === 'swimming' && sport.idlePct >= 35) {
    return `${sport.idlePct.toFixed(0)}% of your pool time was contemplating life at the wall.`;
  }
  if (sport.key === 'cycling' && sport.sessions <= 3) {
    return `Only ${sport.sessions} ${sport.sessions === 1 ? 'ride' : 'rides'}. The bike deserves an apology.`;
  }
  if (sport.yoy?.status === 'new_sport') {
    return `Brand new obsession unlocked in ${year}.`;
  }
  if (sport.yoy?.status === 'compared' && sport.yoy.sessionsDeltaPct >= 100) {
    return `Up ${Math.round(sport.yoy.sessionsDeltaPct)}% sessions vs ${prevYear}. Actual plot twist.`;
  }
  if (sport.yoy?.status === 'compared' && sport.yoy.longestDistDeltaPct <= -20) {
    return `Shorter peak distance than ${prevYear}, faster vibes.`;
  }
  if (sport.key === 'running') {
    return `${Math.round(sport.calories).toLocaleString('en-US')} kcal left on the road.`;
  }
  if (sport.key === 'walking') {
    return 'Active recovery counts. Even the slow strolls.';
  }
  return `Logged across ${sport.sessions} dedicated sessions.`;
}

function drawCheekyCallout(ctx, text, y, palette, accent, { maxHeight = 120, isAlert = false } = {}) {
  const padX = 28;
  const padY = 22;
  setFont(ctx, 500, 26, FONT_SANS);
  const lines = wrapTextLines(ctx, text, SAFE_WIDTH - padX * 2 - 12, 3);
  const lineH = 36;
  const boxH = Math.min(maxHeight, padY * 2 + lines.length * lineH);
  if (y + boxH > CONTENT_BOTTOM) return y;

  drawPanel(ctx, SAFE_LEFT, y, SAFE_WIDTH, boxH, 22, palette, {
    fill: isAlert ? palette.dangerBg : palette.surface,
    borderColor: isAlert ? hexToRgba(palette.danger, 0.45) : palette.border,
  });

  // Left accent bar
  ctx.save();
  roundedRectPath(ctx, SAFE_LEFT + 14, y + 18, 6, boxH - 36, 3);
  ctx.fillStyle = isAlert ? palette.danger : accent;
  ctx.fill();

  ctx.fillStyle = isAlert ? palette.text : palette.textMuted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], SAFE_LEFT + padX + 12, y + padY + i * lineH);
  }
  ctx.restore();
  return y + boxH;
}

// ---------------------------------------------------------------------------
// Individual card renderers
// ---------------------------------------------------------------------------

function drawCoverCard(ctx, card, state, palette) {
  const s = card.data;
  const accent = resolveAccent(card.accent, palette);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, s.coverageLabel || s.year, 'G-WRAPPED · UNOFFICIAL', accent, palette);

  // Constellation of session dots (up to 72 dots, neatly centered)
  const dots = s.sessionDots.slice(0, 72);
  const gridBoxW = 760;
  const gridBoxH = 210;
  const gridX = (STORY_WIDTH - gridBoxW) / 2;
  const gridY = 338;
  const grid = computeDotGrid(Math.max(1, dots.length), gridBoxW, gridBoxH, { minCols: 12, maxCols: 18, maxRadius: 15 });
  const startX = gridX + (gridBoxW - grid.gridW) / 2 + grid.step / 2;
  const startY = gridY + (gridBoxH - grid.gridH) / 2 + grid.step / 2;

  for (let i = 0; i < dots.length; i++) {
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    const dx = startX + col * grid.step;
    const dy = startY + row * grid.step;
    ctx.beginPath();
    ctx.arc(dx, dy, grid.radius, 0, Math.PI * 2);
    ctx.fillStyle = resolveAccent(dots[i].color, palette, dots[i].colorLight);
    ctx.fill();
  }

  // Giant hero year
  ctx.save();
  const yearStr = String(s.year);
  const yearSize = fitFontSize(ctx, yearStr, SAFE_WIDTH, 224, 140, 700, FONT_SANS);
  setFont(ctx, 700, yearSize, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(yearStr, STORY_WIDTH / 2, 576);
  ctx.restore();

  // Persona badge pill
  setFont(ctx, 600, 30, FONT_SANS);
  const personaTitle = truncateText(ctx, s.persona.title, SAFE_WIDTH - 80);
  const badgeW = Math.min(SAFE_WIDTH, ctx.measureText(personaTitle).width + 64);
  const badgeH = 66;
  const badgeX = (STORY_WIDTH - badgeW) / 2;
  const badgeY = 824;

  ctx.save();
  roundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
  ctx.fillStyle = hexToRgba(accent, palette.isDark ? 0.16 : 0.14);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(accent, 0.45);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(personaTitle, STORY_WIDTH / 2, badgeY + badgeH / 2 + 1);
  ctx.restore();

  // Subtitle
  ctx.save();
  setFont(ctx, 500, 32, FONT_SANS);
  ctx.fillStyle = palette.textMuted;
  drawWrappedText(ctx, s.persona.subtitle, STORY_WIDTH / 2, 922, SAFE_WIDTH - 64, 44, {
    maxLines: 3,
    align: 'center',
  });
  ctx.restore();

  // 2x2 KPI Grid
  const gridTop = 1138;
  const gap = 24;
  const tileW = (SAFE_WIDTH - gap) / 2;
  const tileH = 224;
  const delta = s.overallYoy ? formatDeltaPill(s.overallYoy.sessionsDeltaPct, `vs ${s.prevYear}`) : null;

  drawKpiTile(
    ctx,
    SAFE_LEFT,
    gridTop,
    tileW,
    tileH,
    'Workouts',
    String(s.totalSessions),
    `${s.activeDays} active days`,
    palette,
    { deltaPill: delta, valueSize: 72 },
  );
  drawKpiTile(
    ctx,
    SAFE_LEFT + tileW + gap,
    gridTop,
    tileW,
    tileH,
    'Moving Time',
    formatDuration(s.totalMovingSec, { compact: true }),
    `${formatDuration(s.totalElapsedSec, { compact: true })} elapsed`,
    palette,
    { valueSize: 64 },
  );
  drawKpiTile(
    ctx,
    SAFE_LEFT,
    gridTop + tileH + gap,
    tileW,
    tileH,
    'Distance',
    formatDistance(s.totalDistanceKm, state.unitSystem),
    `${s.sports.length} ${s.sports.length === 1 ? 'sport' : 'sports'}`,
    palette,
    { valueSize: 64 },
  );
  drawKpiTile(
    ctx,
    SAFE_LEFT + tileW + gap,
    gridTop + tileH + gap,
    tileW,
    tileH,
    'Calories',
    Math.round(s.totalCalories).toLocaleString('en-US'),
    s.calorieDots.totalDisplay,
    palette,
    { accent: resolveAccent('#e1ad57', palette), valueSize: 64 },
  );

  drawChromeFooter(ctx, palette);
}

function drawDotsOverviewCard(ctx, card, _state, palette) {
  const s = card.data;
  const accent = resolveAccent(card.accent, palette, s.sports[0]?.accentLight);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, s.year, 'EVERY SESSION MAPPED', accent, palette);

  // Big stat header
  ctx.save();
  const numStr = String(s.totalSessions);
  setFont(ctx, 700, 128, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(numStr, SAFE_LEFT, CONTENT_TOP);
  const numW = ctx.measureText(numStr).width;

  setFont(ctx, 500, 28, FONT_MONO);
  ctx.fillStyle = accent;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('dots · 1 dot = 1 workout', SAFE_LEFT + numW + 22, CONTENT_TOP + 104);

  setFont(ctx, 500, 30, FONT_SANS);
  ctx.fillStyle = palette.textMuted;
  drawWrappedText(
    ctx,
    `Busiest month: ${s.busiestMonth.name} (${s.busiestMonth.count} workouts) across ${s.activeMonthsCount} active months.`,
    SAFE_LEFT,
    CONTENT_TOP + 148,
    SAFE_WIDTH,
    42,
    { maxLines: 2 },
  );
  ctx.restore();

  // Inset dot-matrix well
  const wellY = 556;
  const wellH = 740;
  drawPanel(ctx, SAFE_LEFT, wellY, SAFE_WIDTH, wellH, 32, palette, { inset: true });

  const maxDots = 168;
  const shown = s.sessionDots.slice(0, maxDots);
  const extra = Math.max(0, s.sessionDots.length - shown.length);

  // Reserve room at bottom for legend chips
  const legendReservedH = extra > 0 ? 186 : 148;
  const pad = 42;
  const dotAreaW = SAFE_WIDTH - pad * 2;
  const dotAreaH = wellH - pad - legendReservedH;
  const grid = computeDotGrid(Math.max(1, shown.length), dotAreaW, dotAreaH, { minCols: 8, maxCols: 18, maxRadius: 20 });
  const startX = SAFE_LEFT + pad + (dotAreaW - grid.gridW) / 2 + grid.step / 2;
  const startY = wellY + pad + (dotAreaH - grid.gridH) / 2 + grid.step / 2;

  for (let i = 0; i < shown.length; i++) {
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    const dx = startX + col * grid.step;
    const dy = startY + row * grid.step;
    ctx.beginPath();
    ctx.arc(dx, dy, grid.radius, 0, Math.PI * 2);
    ctx.fillStyle = resolveAccent(shown[i].color, palette, shown[i].colorLight);
    ctx.fill();
  }

  let legendTop = wellY + wellH - legendReservedH + 14;
  if (extra > 0) {
    ctx.save();
    setFont(ctx, 500, 22, FONT_MONO);
    ctx.fillStyle = palette.textSubtle;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`+${extra} more sessions logged`, STORY_WIDTH / 2, legendTop);
    ctx.restore();
    legendTop += 38;
  }

  // Wrapped legend chips inside the dot well
  const legendXMin = SAFE_LEFT + 34;
  const legendXMax = SAFE_RIGHT - 34;
  let lx = legendXMin;
  let ly = legendTop;
  const chipH = 38;
  const chipGap = 12;

  setFont(ctx, 500, 20, FONT_MONO);
  for (const sp of s.sports.slice(0, 8)) {
    const label = `${sp.name} (${sp.sessions})`;
    const chipW = Math.min(legendXMax - legendXMin, ctx.measureText(label).width + 48);
    if (lx + chipW > legendXMax && lx > legendXMin) {
      lx = legendXMin;
      ly += chipH + 10;
    }
    if (ly + chipH > wellY + wellH - 18) break;

    ctx.save();
    roundedRectPath(ctx, lx, ly, chipW, chipH, chipH / 2);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(lx + 18, ly + chipH / 2, 7, 0, Math.PI * 2);
    ctx.fillStyle = resolveAccent(sp.accent, palette, sp.accentLight);
    ctx.fill();

    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, label, chipW - 38), lx + 32, ly + chipH / 2 + 1);
    ctx.restore();
    lx += chipW + chipGap;
  }

  // Monthly rhythm bar chart
  const chartY = 1334;
  const chartH = 290;
  drawPanel(ctx, SAFE_LEFT, chartY, SAFE_WIDTH, chartH, 28, palette);

  ctx.save();
  setFont(ctx, 600, 20, FONT_MONO);
  ctx.fillStyle = palette.textSubtle;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('MONTHLY ACTIVITY RHYTHM', SAFE_LEFT + 34, chartY + 26);

  const monthLabels = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const maxCount = Math.max(1, ...s.monthlyCounts);
  const barsX = SAFE_LEFT + 34;
  const barsW = SAFE_WIDTH - 68;
  const barGap = 14;
  const barColW = (barsW - barGap * 11) / 12;
  const barTrackTop = chartY + 72;
  const barTrackH = 152;

  for (let i = 0; i < 12; i++) {
    const count = s.monthlyCounts[i];
    const bx = barsX + i * (barColW + barGap);
    const isBusiest = count === s.busiestMonth.count && count > 0;

    roundedRectPath(ctx, bx, barTrackTop, barColW, barTrackH, 10);
    ctx.fillStyle = palette.trackBg;
    ctx.fill();

    if (count > 0) {
      const fillH = Math.max(14, (count / maxCount) * barTrackH);
      roundedRectPath(ctx, bx, barTrackTop + barTrackH - fillH, barColW, fillH, 10);
      ctx.fillStyle = isBusiest ? accent : palette.barMuted;
      ctx.fill();
    }

    setFont(ctx, isBusiest ? 700 : 500, 21, FONT_MONO);
    ctx.fillStyle = isBusiest ? accent : palette.textSubtle;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(monthLabels[i], bx + barColW / 2, barTrackTop + barTrackH + 14);
  }
  ctx.restore();

  drawChromeFooter(ctx, palette);
}

function drawSpeedBoltCard(ctx, card, state, palette) {
  const s = card.data;
  const sc = s.speedComparison;
  const primarySport = s.sports.find((sp) => sp.key === sc.primarySportKey);
  const accent = resolveAccent(sc.primaryAccent, palette, primarySport?.accentLight);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, s.year, 'SPEED BENCHMARK', accent, palette);

  // Bolt hero pct
  const pctStr = `${sc.boltPeakPct.toFixed(1)}%`;
  ctx.save();
  const pctSize = fitFontSize(ctx, pctStr, SAFE_WIDTH, 184, 120, 700, FONT_SANS);
  setFont(ctx, 700, pctSize, FONT_SANS);
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(pctStr, STORY_WIDTH / 2, 304);

  setFont(ctx, 700, 38, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.fillText("of Usain Bolt's peak speed", STORY_WIDTH / 2, 502);

  setFont(ctx, 500, 26, FONT_MONO);
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(
    `${formatSpeed(sc.verifiedPeakKmh, state.unitSystem)} vs ${formatSpeed(44.72, state.unitSystem)} (100m WR peak)`,
    STORY_WIDTH / 2,
    562,
  );
  ctx.restore();

  let cursorY = 618;
  if (sc.yoySpeedDeltaPct !== null) {
    const yoy = formatDeltaPill(sc.yoySpeedDeltaPct, `vs ${s.prevYear}`);
    if (yoy) {
      setFont(ctx, 600, 21, FONT_MONO);
      const pw = measurePillWidth(ctx, yoy.text, 22);
      drawDeltaPill(ctx, yoy.text, (STORY_WIDTH - pw) / 2, cursorY, yoy.dir, palette, { height: 46 });
      cursorY += 76;
    }
  } else {
    cursorY += 16;
  }

  // Race track speed ladder panel
  const lanes = sc.speedLadder.slice(0, 4);
  const laneH = 98;
  const lanePanelH = 54 + lanes.length * laneH + 18;
  drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, lanePanelH, 30, palette);

  const trackPadX = 36;
  const trackW = SAFE_WIDTH - trackPadX * 2;
  let ly = cursorY + 34;

  for (const entry of lanes) {
    const barPct = Math.min(1, Math.max(0.05, entry.kmh / 44.72));
    const fillColor = entry.id === 'bolt'
      ? palette.boltColor
      : entry.id === 'kipchoge'
        ? palette.kipchogeColor
        : entry.id === 'user-avg'
          ? palette.userAvgColor
          : accent;

    ctx.save();
    setFont(ctx, entry.isUser ? 700 : 500, 26, FONT_SANS);
    ctx.fillStyle = entry.isUser ? palette.text : palette.textMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(ctx, entry.label, trackW - 210), SAFE_LEFT + trackPadX, ly);

    setFont(ctx, 600, 24, FONT_MONO);
    ctx.fillStyle = entry.isUser ? accent : palette.textMuted;
    ctx.textAlign = 'right';
    ctx.fillText(formatSpeed(entry.kmh, state.unitSystem), SAFE_RIGHT - trackPadX, ly + 2);

    const barY = ly + 42;
    const barH = 28;
    roundedRectPath(ctx, SAFE_LEFT + trackPadX, barY, trackW, barH, barH / 2);
    ctx.fillStyle = palette.trackBg;
    ctx.fill();

    roundedRectPath(ctx, SAFE_LEFT + trackPadX, barY, Math.max(barH, trackW * barPct), barH, barH / 2);
    ctx.fillStyle = fillColor;
    ctx.fill();

    // Subtle start/finish tick marks at 25%, 50%, 75%
    ctx.strokeStyle = palette.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,20,20,0.08)';
    ctx.lineWidth = 2;
    for (const mark of [0.25, 0.5, 0.75]) {
      const mx = SAFE_LEFT + trackPadX + trackW * mark;
      ctx.beginPath();
      ctx.moveTo(mx, barY - 4);
      ctx.lineTo(mx, barY + barH + 4);
      ctx.stroke();
    }
    ctx.restore();

    ly += laneH;
  }

  cursorY += lanePanelH + 28;

  // Secondary benchmarks (up to 2)
  if (sc.secondaryBenchmarks && sc.secondaryBenchmarks.length > 0) {
    const benches = sc.secondaryBenchmarks.slice(0, 2);
    const gap = 24;
    const tileW = benches.length === 1 ? SAFE_WIDTH : (SAFE_WIDTH - gap) / 2;
    const tileH = 196;

    benches.forEach((b, idx) => {
      const bx = SAFE_LEFT + idx * (tileW + gap);
      const bAccent = resolveAccent(b.accent, palette);
      drawPanel(ctx, bx, cursorY, tileW, tileH, 26, palette);
      const innerW = tileW - 52;

      ctx.save();
      setFont(ctx, 600, 19, FONT_MONO);
      ctx.fillStyle = palette.textSubtle;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(ctx, b.label.toUpperCase(), innerW), bx + 26, cursorY + 26);

      setFont(ctx, 700, 68, FONT_SANS);
      ctx.fillStyle = bAccent;
      ctx.fillText(`${b.pct.toFixed(0)}%`, bx + 26, cursorY + 60);

      setFont(ctx, 500, 22, FONT_MONO);
      ctx.fillStyle = palette.textMuted;
      ctx.textBaseline = 'bottom';
      ctx.fillText(truncateText(ctx, b.detail, innerW), bx + 26, cursorY + tileH - 24);
      ctx.restore();
    });

    cursorY += tileH + 28;
  }

  // GPS glitch bonus or fun comparison line
  if (sc.rawGlitchKmh !== null) {
    const glitchText = `GPS Glitch Bonus: watch once swore you hit ${formatSpeed(sc.rawGlitchKmh, state.unitSystem)} (${sc.boltGlitchPct.toFixed(0)}% Bolt). Excluded for fairness.`;
    drawCheekyCallout(ctx, glitchText, cursorY, palette, accent, { isAlert: true, maxHeight: 140 });
  } else if (sc.funComparison) {
    drawCheekyCallout(ctx, sc.funComparison, cursorY, palette, accent, { maxHeight: 120 });
  }

  drawChromeFooter(ctx, palette);
}

function drawSportCard(ctx, card, state, palette) {
  const s = card.data;
  const sp = card.sport;
  const accent = resolveAccent(sp.accent, palette, sp.accentLight);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, s.year, `SPORT · ${Math.round(sp.sharePct)}% OF YEAR`, accent, palette);

  const isSwim = sp.key === 'swimming';
  const hasDistance = sp.distanceKm > 0.05;
  const primaryHeroVal = hasDistance
    ? formatDistance(sp.distanceKm, state.unitSystem, sp.key)
    : formatDuration(sp.movingSec, { compact: true });
  const heroSub = isSwim
    ? `${sp.poolLengths25m.toLocaleString('en-US')} lengths (25m) · ${sp.sessions} swims`
    : hasDistance
      ? `${sp.sessions} ${sp.sessions === 1 ? 'session' : 'sessions'} · ${formatDuration(sp.movingSec, { compact: true })} moving`
      : `${sp.sessions} ${sp.sessions === 1 ? 'session' : 'sessions'} · ${Math.round(sp.calories).toLocaleString('en-US')} kcal burned`;

  // Sport dot badge + name
  ctx.save();
  ctx.beginPath();
  ctx.arc(SAFE_LEFT + 18, CONTENT_TOP + 26, 15, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  setFont(ctx, 700, 50, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, sp.name, SAFE_WIDTH - 64), SAFE_LEFT + 52, CONTENT_TOP + 26);

  // Giant hero distance value
  const heroSize = fitFontSize(ctx, primaryHeroVal, SAFE_WIDTH, 148, 86, 700, FONT_SANS);
  setFont(ctx, 700, heroSize, FONT_SANS);
  ctx.fillStyle = accent;
  ctx.textBaseline = 'top';
  ctx.fillText(primaryHeroVal, SAFE_LEFT, CONTENT_TOP + 76);

  setFont(ctx, 500, 29, FONT_SANS);
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(truncateText(ctx, heroSub, SAFE_WIDTH), SAFE_LEFT, CONTENT_TOP + 76 + heroSize + 14);
  ctx.restore();

  let cursorY = CONTENT_TOP + 76 + heroSize + 68;

  // YoY pills strip
  if (sp.yoy?.status === 'compared') {
    const dSess = formatDeltaPill(sp.yoy.sessionsDeltaPct, 'sessions');
    const dDist = formatDeltaPill(sp.yoy.distanceDeltaPct, 'distance');
    let px = SAFE_LEFT;
    ctx.save();
    setFont(ctx, 600, 21, FONT_MONO);
    ctx.fillStyle = palette.textSubtle;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const vsTxt = `vs ${s.prevYear}`;
    ctx.fillText(vsTxt, px, cursorY + 22);
    px += ctx.measureText(vsTxt).width + 18;
    ctx.restore();

    if (dSess) {
      const pw = drawDeltaPill(ctx, dSess.text, px, cursorY, dSess.dir, palette, { height: 44, fontSize: 20 });
      px += pw + 12;
    }
    if (dDist && px + 140 <= SAFE_RIGHT) {
      drawDeltaPill(ctx, dDist.text, px, cursorY, dDist.dir, palette, { height: 44, fontSize: 20 });
    }
    cursorY += 74;
  } else if (sp.yoy?.status === 'new_sport') {
    drawDeltaPill(ctx, `★ NEW IN ${s.year}`, SAFE_LEFT, cursorY, 'up', palette, { height: 44, fontSize: 20 });
    cursorY += 74;
  } else {
    cursorY += 18;
  }

  // Volume dot-matrix panel
  const dotsCount = Math.min(MAX_VOLUME_DOTS, sp.volumeDots.dots);
  const prevDotsRaw = sp.volumeDots.prevDots;
  const prevDots = prevDotsRaw !== null ? Math.min(MAX_VOLUME_DOTS, prevDotsRaw) : null;
  const ghostCount = prevDots !== null && prevDots > dotsCount ? prevDots - dotsCount : 0;
  const overflowCount = Math.max(0, sp.volumeDots.dots - MAX_VOLUME_DOTS);
  const prevOverflowCount = prevDotsRaw !== null ? Math.max(0, prevDotsRaw - MAX_VOLUME_DOTS) : 0;
  const totalPlotted = Math.max(1, dotsCount + ghostCount);

  const wellH = Math.min(540, Math.max(380, CONTENT_BOTTOM - cursorY - 360));
  drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, wellH, 30, palette, { inset: true });

  const pad = 38;
  const dotAreaW = SAFE_WIDTH - pad * 2;
  const dotAreaH = wellH - pad - 82;
  const grid = computeDotGrid(totalPlotted, dotAreaW, dotAreaH, { minCols: 8, maxCols: 18, maxRadius: 21 });
  const startX = SAFE_LEFT + pad + (dotAreaW - grid.gridW) / 2 + grid.step / 2;
  const startY = cursorY + pad + (dotAreaH - grid.gridH) / 2 + grid.step / 2;

  for (let i = 0; i < dotsCount + ghostCount; i++) {
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    const dx = startX + col * grid.step;
    const dy = startY + row * grid.step;
    const isGhost = i >= dotsCount;
    const isGain = !isGhost && prevDots !== null && i >= prevDots;

    ctx.beginPath();
    ctx.arc(dx, dy, grid.radius, 0, Math.PI * 2);
    ctx.fillStyle = isGhost ? palette.ghostDot : accent;
    ctx.fill();

    if (isGain) {
      ctx.beginPath();
      ctx.arc(dx, dy, grid.radius + 3, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(accent, 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Legend row inside well
  const overflowNote = overflowCount > 0 || prevOverflowCount > 0
    ? ` (+${Math.max(overflowCount, prevOverflowCount)} not shown)`
    : '';
  const legendText = prevDotsRaw !== null
    ? `${sp.volumeDots.legend}${overflowNote}  ·  ${s.prevYear}: ${prevDotsRaw} dots`
    : `${sp.volumeDots.legend}${overflowNote}`;
  ctx.save();
  setFont(ctx, 500, 22, FONT_MONO);
  ctx.beginPath();
  ctx.arc(SAFE_LEFT + 44, cursorY + wellH - 42, 8, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, legendText.replace(/^●\s*=\s*/, ''), SAFE_WIDTH - 108), SAFE_LEFT + 64, cursorY + wellH - 41);
  ctx.restore();

  cursorY += wellH + 28;

  // 3-tile KPI strip
  const paceLabel = sp.key === 'cycling'
    ? formatSpeed(sp.avgSpeedKmh, state.unitSystem)
    : sp.avgPaceSec
      ? formatPaceForUnit(sp.avgPaceSec, sp.key, state.unitSystem)
      : '--';

  const bestLabel = sp.longestSession
    ? sp.longestSession.distanceKm > 0
      ? formatDistance(sp.longestSession.distanceKm, state.unitSystem, sp.key)
      : formatDuration(sp.longestSession.movingSec, { compact: true })
    : '--';

  const thirdLabel = isSwim && sp.avgSwolf ? 'Avg SWOLF' : sp.maxHr ? 'Max HR' : 'Calories';
  const thirdValue = isSwim && sp.avgSwolf
    ? `${Math.round(sp.avgSwolf)}`
    : sp.maxHr
      ? `${Math.round(sp.maxHr)}`
      : `${Math.round(sp.calories)}`;

  const gap = 20;
  const tileW = (SAFE_WIDTH - gap * 2) / 3;
  const tileH = 166;
  drawKpiTile(ctx, SAFE_LEFT, cursorY, tileW, tileH, sp.key === 'cycling' ? 'Avg Speed' : 'Avg Pace', paceLabel, null, palette, { valueSize: 44 });
  drawKpiTile(ctx, SAFE_LEFT + tileW + gap, cursorY, tileW, tileH, 'Longest', bestLabel, null, palette, { valueSize: 44 });
  drawKpiTile(ctx, SAFE_LEFT + (tileW + gap) * 2, cursorY, tileW, tileH, thirdLabel, thirdValue, null, palette, { valueSize: 44 });

  cursorY += tileH + 28;

  // Cheeky closing line
  drawCheekyCallout(ctx, sportCheekyLine(sp, s.year, s.prevYear), cursorY, palette, accent, { maxHeight: 130 });

  drawChromeFooter(ctx, palette);
}

function drawYoyCompareCard(ctx, card, _state, palette) {
  const s = card.data;
  const overall = s.overallYoy || { sessionsDeltaPct: null, prevSessions: 0 };
  const accent = resolveAccent(card.accent, palette);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, `${s.prevYear} → ${s.year}`, 'YEAR-OVER-YEAR', accent, palette);

  const bigNum = overall.sessionsDeltaPct !== null
    ? `${overall.sessionsDeltaPct > 0 ? '+' : ''}${Math.round(overall.sessionsDeltaPct)}%`
    : 'NEW';

  ctx.save();
  setFont(ctx, 700, 128, FONT_SANS);
  ctx.fillStyle = accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(bigNum, SAFE_LEFT, CONTENT_TOP);

  setFont(ctx, 500, 29, FONT_SANS);
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(`total workouts (${overall.prevSessions} → ${s.totalSessions})`, SAFE_LEFT, CONTENT_TOP + 140);
  ctx.restore();

  let cursorY = CONTENT_TOP + 194;

  // Partial year coverage note
  const coverageNote = s.currentYearCoverageNote || s.prevYearCoverageNote;
  if (coverageNote) {
    drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, 66, 18, palette, {
      fill: palette.warningBg,
      borderColor: hexToRgba(palette.warning, 0.45),
      borderWidth: 1.5,
    });
    ctx.save();
    setFont(ctx, 500, 22, FONT_MONO);
    ctx.fillStyle = palette.warning;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, `i  ${coverageNote}`, SAFE_WIDTH - 48), SAFE_LEFT + 24, cursorY + 34);
    ctx.restore();
    cursorY += 90;
  }

  // Paired horizontal bars for top 5 sports
  const compared = s.sports.slice(0, 5);
  const rowH = 148;
  const panelH = 44 + compared.length * rowH + 16;
  drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, panelH, 30, palette);

  const padX = 36;
  const innerW = SAFE_WIDTH - padX * 2;
  let ry = cursorY + 34;

  for (const sp of compared) {
    const spAccent = resolveAccent(sp.accent, palette, sp.accentLight);
    const prevCount = sp.yoy?.status === 'compared' ? sp.yoy.prevSessions : 0;
    const maxVal = Math.max(1, prevCount, sp.sessions);
    const prevRatio = prevCount > 0 ? Math.max(0.05, prevCount / maxVal) : 0;
    const currRatio = Math.max(0.05, sp.sessions / maxVal);
    const delta = sp.yoy?.status === 'compared'
      ? formatDeltaPill(sp.yoy.sessionsDeltaPct)
      : { text: 'NEW', dir: 'up' };

    // Row header: dot + sport name + delta pill
    ctx.save();
    ctx.beginPath();
    ctx.arc(SAFE_LEFT + padX + 10, ry + 18, 9, 0, Math.PI * 2);
    ctx.fillStyle = spAccent;
    ctx.fill();

    setFont(ctx, 700, 28, FONT_SANS);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, sp.name, innerW - 220), SAFE_LEFT + padX + 30, ry + 18);
    ctx.restore();

    if (delta) {
      drawDeltaPill(ctx, delta.text, SAFE_RIGHT - padX, ry - 2, delta.dir, palette, {
        height: 40,
        fontSize: 19,
        alignRight: true,
      });
    }

    // Bars geometry
    const yrW = 76;
    const cntW = 64;
    const trackX = SAFE_LEFT + padX + yrW;
    const trackW = innerW - yrW - cntW;
    const barH = 22;

    // Prev year bar
    const py = ry + 54;
    ctx.save();
    setFont(ctx, 500, 20, FONT_MONO);
    ctx.fillStyle = palette.textSubtle;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(s.prevYear), SAFE_LEFT + padX, py + barH / 2 + 1);

    roundedRectPath(ctx, trackX, py, trackW, barH, barH / 2);
    ctx.fillStyle = palette.trackBg;
    ctx.fill();
    if (prevRatio > 0) {
      roundedRectPath(ctx, trackX, py, Math.max(barH, trackW * prevRatio), barH, barH / 2);
      ctx.fillStyle = palette.barMuted;
      ctx.fill();
    }

    ctx.fillStyle = palette.textSubtle;
    ctx.textAlign = 'right';
    ctx.fillText(String(prevCount), SAFE_RIGHT - padX, py + barH / 2 + 1);

    // Current year bar
    const cy = ry + 88;
    setFont(ctx, 600, 20, FONT_MONO);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'left';
    ctx.fillText(String(s.year), SAFE_LEFT + padX, cy + barH / 2 + 1);

    roundedRectPath(ctx, trackX, cy, trackW, barH, barH / 2);
    ctx.fillStyle = palette.trackBg;
    ctx.fill();
    roundedRectPath(ctx, trackX, cy, Math.max(barH, trackW * currRatio), barH, barH / 2);
    ctx.fillStyle = spAccent;
    ctx.fill();

    ctx.fillStyle = spAccent;
    ctx.textAlign = 'right';
    ctx.fillText(String(sp.sessions), SAFE_RIGHT - padX, cy + barH / 2 + 1);
    ctx.restore();

    ry += rowH;
  }

  cursorY += panelH + 28;

  if (s.droppedSports.length > 0) {
    const names = s.droppedSports.map((d) => d.name).join(', ');
    drawCheekyCallout(ctx, `Ghosted in ${s.year}: ${names}`, cursorY, palette, accent, { isAlert: true, maxHeight: 120 });
  } else {
    drawCheekyCallout(ctx, `Zero sports abandoned compared to ${s.prevYear}. Respect.`, cursorY, palette, accent, { maxHeight: 110 });
  }

  drawChromeFooter(ctx, palette);
}

function drawFuelRhythmCard(ctx, card, _state, palette) {
  const s = card.data;
  const cd = s.calorieDots;
  const accent = resolveAccent('#e1ad57', palette);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, s.year, 'FUEL & RHYTHM', accent, palette);

  // Big pizza stat
  ctx.save();
  const heroSize = fitFontSize(ctx, cd.totalDisplay, SAFE_WIDTH, 118, 74, 700, FONT_SANS);
  setFont(ctx, 700, heroSize, FONT_SANS);
  ctx.fillStyle = accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(cd.totalDisplay, SAFE_LEFT, CONTENT_TOP);

  setFont(ctx, 500, 30, FONT_MONO);
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(`${Math.round(s.totalCalories).toLocaleString('en-US')} kcal burned`, SAFE_LEFT, CONTENT_TOP + heroSize + 14);
  ctx.restore();

  let cursorY = CONTENT_TOP + heroSize + 74;

  // Dot-matrix pizza well
  const wellH = 470;
  drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, wellH, 30, palette, { inset: true });
  const maxDots = Math.min(MAX_CALORIE_DOTS, Math.max(1, cd.count));
  const overflowCount = Math.max(0, cd.count - MAX_CALORIE_DOTS);
  const pad = 38;
  const dotAreaW = SAFE_WIDTH - pad * 2;
  const dotAreaH = wellH - pad - 82;
  const grid = computeDotGrid(maxDots, dotAreaW, dotAreaH, { minCols: 8, maxCols: 16, maxRadius: 21 });
  const startX = SAFE_LEFT + pad + (dotAreaW - grid.gridW) / 2 + grid.step / 2;
  const startY = cursorY + pad + (dotAreaH - grid.gridH) / 2 + grid.step / 2;

  for (let i = 0; i < Math.min(MAX_CALORIE_DOTS, cd.count); i++) {
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    ctx.beginPath();
    ctx.arc(startX + col * grid.step, startY + row * grid.step, grid.radius, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(SAFE_LEFT + 44, cursorY + wellH - 42, 8, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  setFont(ctx, 500, 22, FONT_MONO);
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const calOverflowTxt = overflowCount > 0 ? ` (+${overflowCount} not shown)` : '';
  ctx.fillText(truncateText(ctx, `= ${cd.unitLabel} (${cd.unitDetail})${calOverflowTxt}`, SAFE_WIDTH - 108), SAFE_LEFT + 62, cursorY + wellH - 41);
  ctx.restore();

  cursorY += wellH + 28;

  // 3-tile KPI strip
  const gap = 20;
  const tileW = (SAFE_WIDTH - gap * 2) / 3;
  const tileH = 162;
  drawKpiTile(ctx, SAFE_LEFT, cursorY, tileW, tileH, 'Peak HR', s.maxHr ? `${Math.round(s.maxHr)} bpm` : '--', null, palette, { valueSize: 42 });
  drawKpiTile(ctx, SAFE_LEFT + tileW + gap, cursorY, tileW, tileH, 'Best Streak', `${s.longestStreakDays}d`, null, palette, { valueSize: 48 });
  drawKpiTile(ctx, SAFE_LEFT + (tileW + gap) * 2, cursorY, tileW, tileH, 'Max Gap', `${s.longestDroughtDays}d`, null, palette, { valueSize: 48 });

  cursorY += tileH + 28;

  // Time-of-day Clock Persona panel
  const todH = Math.min(370, CONTENT_BOTTOM - cursorY);
  drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, todH, 28, palette);

  ctx.save();
  setFont(ctx, 500, 24, FONT_MONO);
  ctx.fillStyle = palette.textSubtle;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('CLOCK PERSONA:', SAFE_LEFT + 34, cursorY + 30);

  const labelW = ctx.measureText('CLOCK PERSONA: ').width;
  setFont(ctx, 700, 28, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.fillText(truncateText(ctx, s.timePersona.label, SAFE_WIDTH - 68 - labelW), SAFE_LEFT + 34 + labelW, cursorY + 26);

  const todTotal = Math.max(1, s.totalSessions);
  const todRows = [
    { label: 'Morning', count: s.timeOfDayBuckets.morning, color: resolveAccent('#e1ad57', palette) },
    { label: 'Midday', count: s.timeOfDayBuckets.midday, color: resolveAccent('#58baa0', palette) },
    { label: 'Evening', count: s.timeOfDayBuckets.evening, color: resolveAccent('#68a8d8', palette) },
    { label: 'Night', count: s.timeOfDayBuckets.night, color: resolveAccent('#b39ddb', palette) },
  ];

  let ty = cursorY + 88;
  const rowStep = 64;
  for (const r of todRows) {
    if (ty + 34 > cursorY + todH - 20) break;
    const pct = Math.round((r.count / todTotal) * 100);
    setFont(ctx, 500, 24, FONT_SANS);
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(r.label, SAFE_LEFT + 34, ty + 15);

    const trackX = SAFE_LEFT + 178;
    const trackW = SAFE_WIDTH - 294;
    const barH = 22;
    roundedRectPath(ctx, trackX, ty + 4, trackW, barH, barH / 2);
    ctx.fillStyle = palette.trackBg;
    ctx.fill();
    if (pct > 0) {
      roundedRectPath(ctx, trackX, ty + 4, Math.max(barH, (pct / 100) * trackW), barH, barH / 2);
      ctx.fillStyle = r.color;
      ctx.fill();
    }

    setFont(ctx, 600, 22, FONT_MONO);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'right';
    ctx.fillText(`${pct}%`, SAFE_RIGHT - 34, ty + 15);
    ty += rowStep;
  }
  ctx.restore();

  drawChromeFooter(ctx, palette);
}

function drawEasterEggsCard(ctx, card, state, palette) {
  const s = card.data;
  const brutal = Boolean(state.brutalMode);
  const accent = resolveAccent('#ee8a8a', palette);
  drawBackground(ctx, palette, accent);
  drawChromeTop(
    ctx,
    s.year,
    brutal ? 'ROAST MODE · UNLOCKED' : 'HONORABLE LETDOWNS',
    accent,
    palette,
  );

  // Heading row + Brutal indicator pill
  ctx.save();
  const heading = brutal ? 'Brutal Honesty Report' : 'Plot Twists & Letdowns';
  const headingSize = fitFontSize(ctx, heading, SAFE_WIDTH - 260, 56, 40, 700, FONT_SANS);
  setFont(ctx, 700, headingSize, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(heading, SAFE_LEFT, CONTENT_TOP + 34);
  ctx.restore();

  drawDeltaPill(
    ctx,
    brutal ? 'BRUTAL ON' : 'KIND MODE',
    SAFE_RIGHT,
    CONTENT_TOP + 10,
    brutal ? 'down' : 'flat',
    palette,
    {
      height: 46,
      fontSize: 20,
      alignRight: true,
      customColor: brutal ? palette.danger : palette.textMuted,
      customBg: brutal ? palette.dangerBg : palette.surface,
    },
  );

  const eggs = s.easterEggs.slice(0, 4);
  let cursorY = CONTENT_TOP + 96;
  const availH = CONTENT_BOTTOM - cursorY;
  const gap = 22;
  const cardH = Math.min(286, Math.floor((availH - gap * (eggs.length - 1)) / Math.max(1, eggs.length)));

  for (const egg of eggs) {
    const eggAccent = resolveAccent(egg.accent, palette);
    drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, cardH, 26, palette, {
      borderColor: hexToRgba(eggAccent, 0.35),
      borderWidth: 2,
    });

    // Left accent strip
    ctx.save();
    roundedRectPath(ctx, SAFE_LEFT + 14, cursorY + 26, 7, cardH - 52, 4);
    ctx.fillStyle = eggAccent;
    ctx.fill();

    const innerX = SAFE_LEFT + 40;
    const innerW = SAFE_WIDTH - 72;

    // Top meta row: tag + stat
    setFont(ctx, 600, 19, FONT_MONO);
    ctx.fillStyle = eggAccent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(ctx, egg.tag, innerW * 0.55), innerX, cursorY + 26);

    ctx.fillStyle = palette.textSubtle;
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, egg.stat, innerW * 0.45), SAFE_RIGHT - 32, cursorY + 26);

    // Title
    const titleSize = fitFontSize(ctx, egg.title, innerW, 34, 26, 700, FONT_SANS);
    setFont(ctx, 700, titleSize, FONT_SANS);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(ctx, egg.title, innerW), innerX, cursorY + 62);

    // Copy (switches dynamically with Brutal Mode)
    const copy = brutal ? egg.brutalPunchline : egg.punchline;
    setFont(ctx, 400, 26, FONT_SANS);
    ctx.fillStyle = palette.textMuted;
    const maxCopyLines = cardH >= 260 ? 3 : 2;
    drawWrappedText(ctx, copy, innerX, cursorY + 114, innerW, 36, { maxLines: maxCopyLines });
    ctx.restore();

    cursorY += cardH + gap;
  }

  drawChromeFooter(ctx, palette);
}

function drawSummaryPosterCard(ctx, card, state, palette) {
  const s = card.data;
  const accent = resolveAccent('#58baa0', palette);
  drawBackground(ctx, palette, accent);
  drawChromeTop(ctx, `${s.year} RECAP`, 'CROSSLOOP WRAPPED', accent, palette);

  // Persona headline
  ctx.save();
  const titleSize = fitFontSize(ctx, s.persona.title, SAFE_WIDTH, 76, 52, 700, FONT_SANS);
  setFont(ctx, 700, titleSize, FONT_SANS);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(truncateText(ctx, s.persona.title, SAFE_WIDTH), SAFE_LEFT, CONTENT_TOP + 10);

  setFont(ctx, 500, 27, FONT_MONO);
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(
    truncateText(
      ctx,
      `${s.totalSessions} workouts · ${formatDuration(s.totalMovingSec, { compact: true })} · ${formatDistance(s.totalDistanceKm, state.unitSystem)}`,
      SAFE_WIDTH,
    ),
    SAFE_LEFT,
    CONTENT_TOP + titleSize + 28,
  );
  ctx.restore();

  let cursorY = CONTENT_TOP + titleSize + 104;

  // Top 3 sports rows panel
  const topSports = s.sports.slice(0, 3);
  const sportsPanelH = 54 + topSports.length * 108;
  drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, sportsPanelH, 30, palette);

  let sy = cursorY + 28;
  topSports.forEach((sp, idx) => {
    const spAccent = resolveAccent(sp.accent, palette, sp.accentLight);
    const hasDist = sp.distanceKm > 0.05;
    const metricStr = hasDist
      ? formatDistance(sp.distanceKm, state.unitSystem, sp.key)
      : formatDuration(sp.movingSec, { compact: true });
    const delta = sp.yoy?.status === 'compared'
      ? hasDist
        ? formatDeltaPill(sp.yoy.distanceDeltaPct, 'dist')
        : formatDeltaPill(sp.yoy.movingTimeDeltaPct, 'time')
      : sp.yoy?.status === 'new_sport'
        ? { text: 'NEW', dir: 'up' }
        : null;

    if (idx > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(SAFE_LEFT + 34, sy);
      ctx.lineTo(SAFE_RIGHT - 34, sy);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    const rowCenterY = sy + 54;
    ctx.save();
    ctx.beginPath();
    ctx.arc(SAFE_LEFT + 48, rowCenterY, 12, 0, Math.PI * 2);
    ctx.fillStyle = spAccent;
    ctx.fill();

    setFont(ctx, 700, 34, FONT_SANS);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, sp.name, 360), SAFE_LEFT + 76, rowCenterY + 1);

    let rightEdge = SAFE_RIGHT - 34;
    if (delta) {
      const pw = drawDeltaPill(ctx, delta.text, rightEdge, rowCenterY - 21, delta.dir, palette, {
        height: 42,
        fontSize: 19,
        alignRight: true,
      });
      rightEdge -= pw + 18;
    }

    setFont(ctx, 600, 30, FONT_MONO);
    ctx.fillStyle = spAccent;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(metricStr, rightEdge, rowCenterY + 1);
    ctx.restore();

    sy += 108;
  });

  cursorY += sportsPanelH + 28;

  // 2 metric chips (vs Usain Bolt & Fuel Burned)
  const sc = s.speedComparison;
  const gap = 24;
  if (sc) {
    const chipW = (SAFE_WIDTH - gap) / 2;
    drawKpiTile(ctx, SAFE_LEFT, cursorY, chipW, 186, 'vs Usain Bolt', `${sc.boltPeakPct.toFixed(1)}%`, formatSpeed(sc.verifiedPeakKmh, state.unitSystem), palette, {
      accent: resolveAccent(sc.primaryAccent, palette),
      valueSize: 66,
    });
    drawKpiTile(ctx, SAFE_LEFT + chipW + gap, cursorY, chipW, 186, 'Fuel Burned', s.calorieDots.totalDisplay, `${Math.round(s.totalCalories).toLocaleString('en-US')} kcal`, palette, {
      accent: resolveAccent('#e1ad57', palette),
      valueSize: 58,
    });
  } else {
    drawKpiTile(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, 186, 'Fuel Burned', s.calorieDots.totalDisplay, `${Math.round(s.totalCalories).toLocaleString('en-US')} kcal`, palette, {
      accent: resolveAccent('#e1ad57', palette),
      valueSize: 66,
    });
  }

  cursorY += 214;

  // #1 Letdown Trophy card
  const topEgg = s.easterEggs[0];
  if (topEgg) {
    const eggAccent = resolveAccent(topEgg.accent || '#ee8a8a', palette);
    const trophyH = 216;
    drawPanel(ctx, SAFE_LEFT, cursorY, SAFE_WIDTH, trophyH, 28, palette, {
      fill: palette.dangerBg,
      borderColor: hexToRgba(palette.danger, 0.42),
    });

    ctx.save();
    setFont(ctx, 600, 20, FONT_MONO);
    ctx.fillStyle = palette.danger;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('#1 LETDOWN TROPHY', SAFE_LEFT + 34, cursorY + 28);

    setFont(ctx, 600, 22, FONT_MONO);
    ctx.fillStyle = eggAccent;
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, topEgg.stat, 360), SAFE_RIGHT - 34, cursorY + 28);

    const tSize = fitFontSize(ctx, topEgg.title, SAFE_WIDTH - 68, 40, 28, 700, FONT_SANS);
    setFont(ctx, 700, tSize, FONT_SANS);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, topEgg.title, SAFE_WIDTH - 68), SAFE_LEFT + 34, cursorY + 68);

    const copy = state.brutalMode ? topEgg.brutalPunchline : topEgg.punchline;
    setFont(ctx, 400, 24, FONT_SANS);
    ctx.fillStyle = palette.textMuted;
    drawWrappedText(ctx, copy, SAFE_LEFT + 34, cursorY + 124, SAFE_WIDTH - 68, 32, { maxLines: 2 });
    ctx.restore();

    cursorY += trophyH + 34;
  }

  // Bottom mini dot strip
  const stripDots = s.sessionDots.slice(0, 60);
  if (stripDots.length > 0 && cursorY + 90 <= CONTENT_BOTTOM) {
    const availH = Math.min(130, CONTENT_BOTTOM - cursorY);
    const grid = computeDotGrid(stripDots.length, SAFE_WIDTH, availH, { minCols: 15, maxCols: 20, maxRadius: 12 });
    const startX = SAFE_LEFT + (SAFE_WIDTH - grid.gridW) / 2 + grid.step / 2;
    const startY = cursorY + (availH - grid.gridH) / 2 + grid.step / 2;
    for (let i = 0; i < stripDots.length; i++) {
      const col = i % grid.cols;
      const row = Math.floor(i / grid.cols);
      ctx.beginPath();
      ctx.arc(startX + col * grid.step, startY + row * grid.step, grid.radius, 0, Math.PI * 2);
      ctx.fillStyle = resolveAccent(stripDots[i].color, palette, stripDots[i].colorLight);
      ctx.fill();
    }
  }

  drawChromeFooter(ctx, palette);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function normalizeState(card, state = {}) {
  return {
    unitSystem: state.unitSystem === 'imperial' || (!state.unitSystem && card.unitSystem === 'imperial')
      ? 'imperial'
      : 'metric',
    brutalMode: Boolean(state.brutalMode),
    theme: state.theme === 'light' ? 'light' : 'dark',
  };
}

function makeCardFilename(card, index) {
  const year = card?.data?.year ?? 'recap';
  const slug = String(card?.id || 'card')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '') || 'card';
  const prefix = Number.isInteger(index) && index >= 0
    ? `${String(index + 1).padStart(2, '0')}-`
    : '';
  return `crossloop-wrapped-${year}-${prefix}${slug}.png`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Render a story card descriptor onto a fresh 1080×1920 Canvas2D element.
 *
 * @param {object} card
 * @param {{ unitSystem?: 'metric' | 'imperial', brutalMode?: boolean, theme?: 'dark' | 'light' }} [state]
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderCardToCanvas(card, state = {}) {
  await ensureFontsLoaded();

  const canvas = document.createElement('canvas');
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for story export.');
  }

  const safeState = normalizeState(card, state);
  const palette = getThemePalette(safeState.theme);

  if (card.id === 'cover') {
    drawCoverCard(ctx, card, safeState, palette);
  } else if (card.id === 'dots-overview') {
    drawDotsOverviewCard(ctx, card, safeState, palette);
  } else if (card.id === 'speed-bolt') {
    drawSpeedBoltCard(ctx, card, safeState, palette);
  } else if (typeof card.id === 'string' && card.id.startsWith('sport-')) {
    drawSportCard(ctx, card, safeState, palette);
  } else if (card.id === 'yoy-compare') {
    drawYoyCompareCard(ctx, card, safeState, palette);
  } else if (card.id === 'fuel-rhythm') {
    drawFuelRhythmCard(ctx, card, safeState, palette);
  } else if (card.id === 'easter-eggs') {
    drawEasterEggsCard(ctx, card, safeState, palette);
  } else {
    drawSummaryPosterCard(ctx, card, safeState, palette);
  }

  return canvas;
}

/**
 * Export a story card to a PNG Blob (1080×1920).
 *
 * @param {object} card
 * @param {{ unitSystem?: 'metric' | 'imperial', brutalMode?: boolean, theme?: 'dark' | 'light' }} [state]
 * @returns {Promise<Blob>}
 */
export async function exportCardPngBlob(card, state = {}) {
  const canvas = await renderCardToCanvas(card, state);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode story card canvas to PNG.'));
      }
    }, 'image/png');
  });
}

/**
 * Download a single story card as a 1080×1920 PNG.
 *
 * @param {object} card
 * @param {{ unitSystem?: 'metric' | 'imperial', brutalMode?: boolean, theme?: 'dark' | 'light' }} [state]
 * @param {number} [index]
 * @returns {Promise<string>} filename
 */
export async function downloadCardPng(card, state = {}, index = -1) {
  const blob = await exportCardPngBlob(card, state);
  const filename = makeCardFilename(card, index);
  triggerDownload(blob, filename);
  return filename;
}

/**
 * Share a story card via native Web Share API (Instagram Stories / OS share sheet)
 * when file sharing is supported; otherwise fall back to PNG download.
 *
 * @param {object} card
 * @param {{ unitSystem?: 'metric' | 'imperial', brutalMode?: boolean, theme?: 'dark' | 'light' }} [state]
 * @param {number} [index]
 * @returns {Promise<{ method: 'share' | 'download', filename: string }>}
 */
export async function shareCardToInstagramStory(card, state = {}, index = -1) {
  const blob = await exportCardPngBlob(card, state);
  const filename = makeCardFilename(card, index);

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof File !== 'undefined'
  ) {
    const file = new File([blob], filename, { type: 'image/png' });
    let canShareFile = false;
    try {
      canShareFile = navigator.canShare({ files: [file] });
    } catch {
      canShareFile = false;
    }

    if (canShareFile) {
      try {
        await navigator.share({
          files: [file],
          title: `CrossLoop G-Wrapped · ${card?.title || card?.data?.year || ''}`.trim(),
          text: `My ${card?.data?.year || ''} training recap — crossloop.app/g-wrapped`,
        });
        return { method: 'share', filename };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          throw err;
        }
        // Fall through to download if native sharing fails unexpectedly.
      }
    }
  }

  triggerDownload(blob, filename);
  return { method: 'download', filename };
}

/**
 * Copy a story card PNG image to the clipboard when supported.
 *
 * @param {object} card
 * @param {{ unitSystem?: 'metric' | 'imperial', brutalMode?: boolean, theme?: 'dark' | 'light' }} [state]
 * @returns {Promise<boolean>}
 */
export async function copyCardImage(card, state = {}) {
  if (
    typeof ClipboardItem === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function'
  ) {
    return false;
  }

  // Call clipboard.write synchronously with a Promise-backed ClipboardItem so Safari preserves user activation.
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': exportCardPngBlob(card, state) }),
    ]);
    return true;
  } catch (err) {
    if (err instanceof TypeError) {
      try {
        const blob = await exportCardPngBlob(card, state);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

/**
 * Render the entire story deck sequentially into a PKZIP archive and trigger download.
 *
 * @param {Array<object>} deck
 * @param {{ unitSystem?: 'metric' | 'imperial', brutalMode?: boolean, theme?: 'dark' | 'light' }} [state]
 * @param {(current: number, total: number, card: object) => void} [onProgress]
 * @returns {Promise<string>} zip filename
 */
export async function downloadAllCardsZip(deck, state = {}, onProgress = null) {
  if (!Array.isArray(deck) || deck.length === 0) {
    throw new Error('No story cards available to export.');
  }

  const entries = [];
  for (let i = 0; i < deck.length; i++) {
    const card = deck[i];
    const blob = await exportCardPngBlob(card, state);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    entries.push({
      name: makeCardFilename(card, i),
      data: bytes,
    });
    if (typeof onProgress === 'function') {
      onProgress(i + 1, deck.length, card);
    }
  }

  const year = deck[0]?.data?.year ?? 'recap';
  const zipFilename = `crossloop-wrapped-${year}-stories.zip`;
  const zipBlob = createZipBlob(entries);
  triggerDownload(zipBlob, zipFilename);
  return zipFilename;
}
