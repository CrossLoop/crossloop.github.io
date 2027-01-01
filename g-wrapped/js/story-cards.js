/**
 * Interactive 9:16 Instagram Story deck builder & safe-zone DOM renderer.
 */

import { formatDuration, formatDistance, formatPaceForUnit, formatSpeed } from './csv-parser.js';
import { MAX_VOLUME_DOTS, MAX_CALORIE_DOTS } from './analytics.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDeltaPill(pct, label = '') {
  if (!Number.isFinite(pct)) return null;
  const rounded = Math.round(pct);
  const sign = rounded > 0 ? '+' : '';
  const dir = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
  const arrow = rounded > 0 ? '▲' : rounded < 0 ? '▼' : '•';
  return {
    text: `${arrow} ${sign}${rounded}%${label ? ` ${label}` : ''}`,
    dir,
  };
}

/**
 * Build the ordered list of Instagram Story cards for a given year summary.
 */
export function buildStoryDeck(yearSummary, options = {}) {
  const unitSystem = options.unitSystem || yearSummary.unitSystem || 'metric';
  const cards = [];

  // 1. Hero Cover
  cards.push({
    id: 'cover',
    category: 'overview',
    label: 'Cover',
    title: `${yearSummary.year} Wrapped`,
    accent: '#58baa0',
    data: yearSummary,
    unitSystem,
  });

  // 2. Year in Dots (● = 1 workout)
  cards.push({
    id: 'dots-overview',
    category: 'overview',
    label: 'Year in Dots',
    title: 'Year in Dots',
    accent: yearSummary.sports[0]?.accent || '#58baa0',
    data: yearSummary,
    unitSystem,
  });

  // 3. Speed vs Usain Bolt
  if (yearSummary.speedComparison) {
    cards.push({
      id: 'speed-bolt',
      category: 'speed',
      label: 'vs Usain Bolt',
      title: 'Speed vs Usain Bolt',
      accent: yearSummary.speedComparison.primaryAccent || '#58baa0',
      data: yearSummary,
      unitSystem,
    });
  }

  // 4. Per-Sport Cards (up to top 5 active sports)
  for (const sport of yearSummary.sports.slice(0, 5)) {
    cards.push({
      id: `sport-${sport.key}`,
      category: `sport-${sport.key}`,
      label: sport.name,
      title: `${sport.name} · ${yearSummary.year}`,
      accent: sport.accent,
      sport,
      data: yearSummary,
      unitSystem,
    });
  }

  // 5. Multi-Sport Year-over-Year Showdown
  if (yearSummary.hasComparison) {
    cards.push({
      id: 'yoy-compare',
      category: 'yoy',
      label: `vs ${yearSummary.prevYear}`,
      title: `${yearSummary.prevYear} vs ${yearSummary.year}`,
      accent: '#58baa0',
      data: yearSummary,
      unitSystem,
    });
  }

  // 6. Fuel & Rhythm (● = 1 pizza slice / whole pizza)
  cards.push({
    id: 'fuel-rhythm',
    category: 'overview',
    label: 'Fuel & Rhythm',
    title: 'Fuel & Rhythm',
    accent: '#e1ad57',
    data: yearSummary,
    unitSystem,
  });

  // 7. Honorable Letdowns & Plot Twists
  cards.push({
    id: 'easter-eggs',
    category: 'letdowns',
    label: 'Letdowns',
    title: 'Honorable Letdowns',
    accent: '#ee8a8a',
    data: yearSummary,
    unitSystem,
  });

  // 8. All-in-One Shareable Summary Poster
  cards.push({
    id: 'summary-poster',
    category: 'overview',
    label: 'Poster',
    title: `${yearSummary.year} Poster`,
    accent: '#58baa0',
    data: yearSummary,
    unitSystem,
  });

  return cards;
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
    return `Active recovery counts. Even the slow strolls.`;
  }
  return `Logged across ${sport.sessions} dedicated sessions.`;
}

function renderStoryChrome(year, kicker, accent) {
  return `
    <div class="story-chrome-top">
      <span class="story-kicker" style="--card-accent:${escapeHtml(accent)}">${escapeHtml(kicker)}</span>
      <span class="story-year-tag">${escapeHtml(year)}</span>
    </div>
  `;
}

function renderStoryFooter() {
  return `
    <div class="story-chrome-bottom">
      <div class="story-brand">
        <svg viewBox="0 0 1024 1024" width="18" height="18" aria-hidden="true" class="story-brand-icon">
          <rect width="1024" height="1024" rx="230" fill="#242927"></rect>
          <path d="M512 512 L329 512 A183 183 0 1 0 512 695 L512 329 A183 183 0 1 1 695 512 Z" fill="none" stroke="#d6ebe4" stroke-width="118" stroke-linejoin="round"></path>
        </svg>
        <span>CROSSLOOP</span>
      </div>
      <span class="story-watermark">crossloop.app/g-wrapped</span>
    </div>
  `;
}

function renderCoverCard(card, state) {
  const s = card.data;
  const { unitSystem } = state;
  const dots = s.sessionDots.slice(0, 72);
  const delta = s.overallYoy ? formatDeltaPill(s.overallYoy.sessionsDeltaPct, `vs ${s.prevYear}`) : null;

  return `
    <div class="story-inner story-cover" style="--card-accent:${escapeHtml(card.accent)}">
      ${renderStoryChrome(s.year, 'G-WRAPPED · UNOFFICIAL', card.accent)}
      <div class="story-body">
        <div class="story-constellation" aria-hidden="true">
          ${dots.map((d) => `<span class="c-dot" style="background:${escapeHtml(d.color)}"></span>`).join('')}
        </div>
        <div class="story-hero-year">${s.year}</div>
        <div class="story-persona-badge">${escapeHtml(s.persona.title)}</div>
        <p class="story-subtitle">${escapeHtml(s.persona.subtitle)}</p>

        <div class="story-kpi-grid">
          <div class="story-kpi-tile">
            <span class="kpi-label">Workouts</span>
            <span class="kpi-value">${s.totalSessions}</span>
            ${delta ? `<span class="yoy-pill yoy-${delta.dir}">${escapeHtml(delta.text)}</span>` : `<span class="kpi-sub">${s.activeDays} active days</span>`}
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">Moving Time</span>
            <span class="kpi-value">${formatDuration(s.totalMovingSec, { compact: true })}</span>
            <span class="kpi-sub">${formatDuration(s.totalElapsedSec, { compact: true })} elapsed</span>
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">Distance</span>
            <span class="kpi-value">${formatDistance(s.totalDistanceKm, unitSystem)}</span>
            <span class="kpi-sub">${s.sports.length} ${s.sports.length === 1 ? 'sport' : 'sports'}</span>
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">Calories</span>
            <span class="kpi-value">${Math.round(s.totalCalories).toLocaleString('en-US')}</span>
            <span class="kpi-sub">${s.calorieDots.totalDisplay}</span>
          </div>
        </div>
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderDotsOverviewCard(card) {
  const s = card.data;
  const maxDots = 168;
  const shown = s.sessionDots.slice(0, maxDots);
  const extra = Math.max(0, s.sessionDots.length - shown.length);

  return `
    <div class="story-inner" style="--card-accent:${escapeHtml(card.accent)}">
      ${renderStoryChrome(s.year, 'EVERY SESSION MAPPED', card.accent)}
      <div class="story-body">
        <div class="story-big-stat">
          <span class="big-num">${s.totalSessions}</span>
          <span class="big-unit">dots · 1 dot = 1 workout</span>
        </div>
        <p class="story-subtitle">
          Busiest month: <strong>${escapeHtml(s.busiestMonth.name)}</strong> (${s.busiestMonth.count} workouts) across ${s.activeMonthsCount} active months.
        </p>

        <div class="dot-well">
          <div class="dot-matrix" role="group" aria-label="${s.totalSessions} workouts plotted as colored dots. Use arrow keys to move between dots.">
            ${shown
              .map(
                (d, idx) =>
                  `<button type="button" class="unit-dot" tabindex="${idx === 0 ? '0' : '-1'}" style="background:${escapeHtml(d.color)};animation-delay:${Math.min(idx * 8, 600)}ms" data-tooltip="${escapeHtml(`${d.title} · ${d.detail}`)}" aria-label="${escapeHtml(`${d.title} · ${d.detail}`)}"></button>`,
              )
              .join('')}
          </div>
          ${extra > 0 ? `<div class="dot-overflow">+${extra} more sessions logged</div>` : ''}
          <div class="dot-legend-row">
            ${s.sports
              .map(
                (sp) =>
                  `<span class="legend-chip"><span class="legend-dot" style="background:${escapeHtml(sp.accent)}"></span>${escapeHtml(sp.name)} (${sp.sessions})</span>`,
              )
              .join('')}
          </div>
        </div>

        <div class="mini-month-bars" aria-label="Monthly activity rhythm">
          ${s.monthlyCounts
            .map((count, i) => {
              const max = Math.max(1, ...s.monthlyCounts);
              const pct = Math.max(6, (count / max) * 100);
              const label = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'][i];
              return `<div class="mbar-col"><div class="mbar-track"><div class="mbar-fill" style="height:${count > 0 ? pct : 0}%;background:${count === s.busiestMonth.count && count > 0 ? 'var(--accent)' : 'var(--bar-muted)'}"></div></div><span class="mbar-lbl">${label}</span></div>`;
            })
            .join('')}
        </div>
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderSpeedBoltCard(card, state) {
  const s = card.data;
  const sc = s.speedComparison;
  const { unitSystem } = state;
  const yoy = sc.yoySpeedDeltaPct !== null ? formatDeltaPill(sc.yoySpeedDeltaPct, `vs ${s.prevYear}`) : null;

  return `
    <div class="story-inner" style="--card-accent:${escapeHtml(sc.primaryAccent)}">
      ${renderStoryChrome(s.year, 'SPEED BENCHMARK', sc.primaryAccent)}
      <div class="story-body">
        <div class="bolt-hero">
          <div class="bolt-pct">${sc.boltPeakPct.toFixed(1)}<span class="bolt-pct-sign">%</span></div>
          <div class="bolt-headline">of Usain Bolt's peak speed</div>
          <div class="bolt-subline">
            ${formatSpeed(sc.verifiedPeakKmh, unitSystem)} vs ${formatSpeed(44.72, unitSystem)} (100m WR peak)
          </div>
          ${yoy ? `<span class="yoy-pill yoy-${yoy.dir}">${escapeHtml(yoy.text)}</span>` : ''}
        </div>

        <div class="race-track-panel">
          ${sc.speedLadder
            .map((entry) => {
              const pct = Math.min(100, Math.max(4, (entry.kmh / 44.72) * 100));
              return `
                <div class="lane-row">
                  <div class="lane-meta">
                    <span class="lane-name ${entry.isUser ? 'lane-user' : ''}">${escapeHtml(entry.label)}</span>
                    <span class="lane-val">${formatSpeed(entry.kmh, unitSystem)}</span>
                  </div>
                  <div class="lane-track">
                    <div class="lane-fill ${entry.isUser ? 'lane-fill-user' : ''}" style="width:${pct.toFixed(1)}%;background:${escapeHtml(entry.color)}"></div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        ${sc.secondaryBenchmarks.length > 0
          ? `<div class="bench-mini-grid">
              ${sc.secondaryBenchmarks
                .slice(0, 2)
                .map(
                  (b) => `
                <div class="bench-tile">
                  <span class="bench-label">${escapeHtml(b.label)}</span>
                  <span class="bench-pct" style="color:${escapeHtml(b.accent)}">${b.pct.toFixed(0)}%</span>
                  <span class="bench-detail">${escapeHtml(b.detail)}</span>
                </div>
              `,
                )
                .join('')}
            </div>`
          : ''}

        ${sc.rawGlitchKmh !== null
          ? `<div class="glitch-footnote">
              ⚡ GPS Glitch Bonus: watch once swore you hit <strong>${formatSpeed(sc.rawGlitchKmh, unitSystem)}</strong> (${sc.boltGlitchPct.toFixed(0)}% Bolt). Excluded for fairness.
            </div>`
          : `<p class="story-cheeky">${escapeHtml(sc.funComparison)}</p>`}
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderSportCard(card, state) {
  const s = card.data;
  const sp = card.sport;
  const { unitSystem } = state;

  const isSwim = sp.key === 'swimming';
  const hasDistance = sp.distanceKm > 0.05;
  const primaryHeroVal = hasDistance
    ? formatDistance(sp.distanceKm, unitSystem, sp.key)
    : formatDuration(sp.movingSec, { compact: true });
  const heroSub = isSwim
    ? `${sp.poolLengths25m.toLocaleString('en-US')} lengths (25m) · ${sp.sessions} swims`
    : hasDistance
      ? `${sp.sessions} ${sp.sessions === 1 ? 'session' : 'sessions'} · ${formatDuration(sp.movingSec, { compact: true })} moving`
      : `${sp.sessions} ${sp.sessions === 1 ? 'session' : 'sessions'} · ${Math.round(sp.calories).toLocaleString('en-US')} kcal burned`;

  const dotsCount = Math.min(MAX_VOLUME_DOTS, sp.volumeDots.dots);
  const prevDotsRaw = sp.volumeDots.prevDots;
  const prevDots = prevDotsRaw !== null ? Math.min(MAX_VOLUME_DOTS, prevDotsRaw) : null;
  const ghostCount = prevDots !== null && prevDots > dotsCount ? prevDots - dotsCount : 0;
  const overflowCount = Math.max(0, sp.volumeDots.dots - MAX_VOLUME_DOTS);
  const prevOverflowCount = prevDotsRaw !== null ? Math.max(0, prevDotsRaw - MAX_VOLUME_DOTS) : 0;

  let yoyHtml = '';
  if (sp.yoy?.status === 'compared') {
    const dSess = formatDeltaPill(sp.yoy.sessionsDeltaPct, 'sessions');
    const dDist = formatDeltaPill(sp.yoy.distanceDeltaPct, 'distance');
    yoyHtml = `
      <div class="sport-yoy-strip">
        <span class="yoy-strip-lbl">vs ${s.prevYear}</span>
        ${dSess ? `<span class="yoy-pill yoy-${dSess.dir}">${escapeHtml(dSess.text)}</span>` : ''}
        ${dDist ? `<span class="yoy-pill yoy-${dDist.dir}">${escapeHtml(dDist.text)}</span>` : ''}
      </div>
    `;
  } else if (sp.yoy?.status === 'new_sport') {
    yoyHtml = `<div class="sport-yoy-strip"><span class="yoy-pill yoy-up">★ NEW IN ${s.year}</span></div>`;
  } else if (sp.yoy?.status === 'partial_year') {
    yoyHtml = `<div class="sport-yoy-strip"><span class="yoy-pill yoy-flat">PARTIAL YEAR</span></div>`;
  }

  const paceLabel =
    sp.key === 'cycling'
      ? formatSpeed(sp.avgSpeedKmh, unitSystem)
      : sp.avgPaceSec
        ? formatPaceForUnit(sp.avgPaceSec, sp.key, unitSystem)
        : '--';

  const bestLabel = sp.longestSession
    ? sp.longestSession.distanceKm > 0
      ? formatDistance(sp.longestSession.distanceKm, unitSystem, sp.key)
      : formatDuration(sp.longestSession.movingSec, { compact: true })
    : '--';

  return `
    <div class="story-inner" style="--card-accent:${escapeHtml(sp.accent)}">
      ${renderStoryChrome(s.year, `SPORT · ${Math.round(sp.sharePct)}% OF YEAR`, sp.accent)}
      <div class="story-body">
        <div class="sport-title-row">
          <span class="sport-dot-badge" style="background:${escapeHtml(sp.accent)}"></span>
          <h2 class="sport-name">${escapeHtml(sp.name)}</h2>
        </div>

        <div class="sport-hero-val" style="color:${escapeHtml(sp.accent)}">${escapeHtml(primaryHeroVal)}</div>
        <div class="sport-hero-sub">${escapeHtml(heroSub)}</div>
        ${yoyHtml}

        <div class="dot-well dot-well-compact">
          <div class="dot-matrix dot-matrix-sport" role="img" aria-label="${sp.volumeDots.dots} dots representing ${escapeHtml(primaryHeroVal)}">
            ${Array.from({ length: dotsCount }, (_, i) => {
              const isNewBeyondPrev = prevDots !== null && i >= prevDots;
              const startVal = i * sp.volumeDots.step;
              const endVal = (i + 1) * sp.volumeDots.step;
              const tip = `${sp.name} · Dot ${i + 1}/${sp.volumeDots.dots} (${startVal.toLocaleString('en-US')}–${endVal.toLocaleString('en-US')} ${sp.volumeDots.unit || ''})${isNewBeyondPrev ? ` · Beyond ${s.prevYear}` : ''}`;
              return `<span class="unit-dot ${isNewBeyondPrev ? 'unit-dot-gain' : ''}" style="background:${escapeHtml(sp.accent)}" data-tooltip="${escapeHtml(tip)}"></span>`;
            }).join('')}
            ${Array.from({ length: ghostCount }, (_, i) => {
              const idx = dotsCount + i;
              const tip = `${s.prevYear} only · Dot ${idx + 1} (${sp.volumeDots.unitLabel})`;
              return `<span class="unit-dot unit-dot-ghost" data-tooltip="${escapeHtml(tip)}"></span>`;
            }).join('')}
          </div>
          ${overflowCount > 0 || prevOverflowCount > 0
            ? `<div class="dot-overflow">+${Math.max(overflowCount, prevOverflowCount)} not shown</div>`
            : ''}
          <div class="dot-legend-single">
            <span class="legend-dot" style="background:${escapeHtml(sp.accent)}"></span>
            <span>${escapeHtml(sp.volumeDots.legend)}</span>
            ${prevDotsRaw !== null ? `<span class="legend-prev">· ${s.prevYear}: ${prevDotsRaw} dots</span>` : ''}
          </div>
        </div>

        <div class="story-kpi-grid story-kpi-3">
          <div class="story-kpi-tile">
            <span class="kpi-label">${sp.key === 'cycling' ? 'Avg Speed' : 'Avg Pace'}</span>
            <span class="kpi-value kpi-sm">${escapeHtml(paceLabel)}</span>
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">Longest</span>
            <span class="kpi-value kpi-sm">${escapeHtml(bestLabel)}</span>
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">${isSwim && sp.avgSwolf ? 'Avg SWOLF' : sp.maxHr ? 'Max HR' : 'Calories'}</span>
            <span class="kpi-value kpi-sm">${isSwim && sp.avgSwolf ? Math.round(sp.avgSwolf) : sp.maxHr ? `${Math.round(sp.maxHr)}` : Math.round(sp.calories)}</span>
          </div>
        </div>

        <p class="story-cheeky">${escapeHtml(sportCheekyLine(sp, s.year, s.prevYear))}</p>
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderYoyCompareCard(card) {
  const s = card.data;
  const compared = s.sports.slice(0, 5);
  const overall = s.overallYoy;

  return `
    <div class="story-inner" style="--card-accent:${escapeHtml(card.accent)}">
      ${renderStoryChrome(`${s.prevYear} → ${s.year}`, 'YEAR-OVER-YEAR', card.accent)}
      <div class="story-body">
        <div class="story-big-stat">
          <span class="big-num">${overall.sessionsDeltaPct !== null ? `${overall.sessionsDeltaPct > 0 ? '+' : ''}${Math.round(overall.sessionsDeltaPct)}%` : 'NEW'}</span>
          <span class="big-unit">total workouts (${overall.prevSessions} → ${s.totalSessions})</span>
        </div>

        ${(s.currentYearCoverageNote || s.prevYearCoverageNote)
          ? `<div class="coverage-note">ℹ ${escapeHtml(s.currentYearCoverageNote || s.prevYearCoverageNote)}</div>`
          : ''}

        <div class="yoy-chart-panel">
          ${compared
            .map((sp) => {
              const prevCount = sp.yoy?.status === 'compared' ? sp.yoy.prevSessions : 0;
              const maxVal = Math.max(1, prevCount, sp.sessions);
              const currPct = Math.max(6, (sp.sessions / maxVal) * 100);
              const prevPct = prevCount > 0 ? Math.max(6, (prevCount / maxVal) * 100) : 0;
              const delta =
                sp.yoy?.status === 'compared'
                  ? formatDeltaPill(sp.yoy.sessionsDeltaPct)
                  : { text: 'NEW', dir: 'up' };
              return `
                <div class="yoy-sport-row">
                  <div class="yoy-row-head">
                    <span class="yoy-sport-name"><span class="legend-dot" style="background:${escapeHtml(sp.accent)}"></span>${escapeHtml(sp.name)}</span>
                    ${delta ? `<span class="yoy-pill yoy-${delta.dir}">${escapeHtml(delta.text)}</span>` : ''}
                  </div>
                  <div class="yoy-bars">
                    <div class="yoy-bar-line">
                      <span class="yoy-yr">${s.prevYear}</span>
                      <div class="yoy-track"><div class="yoy-fill-prev" style="width:${prevPct.toFixed(1)}%"></div></div>
                      <span class="yoy-cnt">${prevCount}</span>
                    </div>
                    <div class="yoy-bar-line">
                      <span class="yoy-yr">${s.year}</span>
                      <div class="yoy-track"><div class="yoy-fill-curr" style="width:${currPct.toFixed(1)}%;background:${escapeHtml(sp.accent)}"></div></div>
                      <span class="yoy-cnt">${sp.sessions}</span>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        ${s.droppedSports.length > 0
          ? `<div class="glitch-footnote">Ghosted in ${s.year}: ${escapeHtml(s.droppedSports.map((d) => d.name).join(', '))}</div>`
          : `<p class="story-cheeky">Zero sports abandoned compared to ${s.prevYear}. Respect.</p>`}
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderFuelRhythmCard(card) {
  const s = card.data;
  const cd = s.calorieDots;
  const maxDots = Math.min(MAX_CALORIE_DOTS, cd.count);
  const overflowCount = Math.max(0, cd.count - MAX_CALORIE_DOTS);
  const todTotal = Math.max(1, s.totalSessions);
  const todRows = [
    { label: 'Morning', count: s.timeOfDayBuckets.morning, color: '#e1ad57' },
    { label: 'Midday', count: s.timeOfDayBuckets.midday, color: '#58baa0' },
    { label: 'Evening', count: s.timeOfDayBuckets.evening, color: '#68a8d8' },
    { label: 'Night', count: s.timeOfDayBuckets.night, color: '#b39ddb' },
  ];

  return `
    <div class="story-inner" style="--card-accent:#e1ad57">
      ${renderStoryChrome(s.year, 'FUEL & RHYTHM', '#e1ad57')}
      <div class="story-body">
        <div class="story-big-stat">
          <span class="big-num" style="color:#e1ad57">${escapeHtml(cd.totalDisplay)}</span>
          <span class="big-unit">${Math.round(s.totalCalories).toLocaleString('en-US')} kcal burned</span>
        </div>

        <div class="dot-well dot-well-compact">
          <div class="dot-matrix dot-matrix-pizza" role="img" aria-label="${cd.count} dots representing ${escapeHtml(cd.totalDisplay)}">
            ${Array.from({ length: maxDots }, (_, i) => {
              const tip = `${cd.unitLabel} #${i + 1} · ${cd.unitDetail}`;
              return `<span class="unit-dot" style="background:#e1ad57" data-tooltip="${escapeHtml(tip)}"></span>`;
            }).join('')}
          </div>
          ${overflowCount > 0 ? `<div class="dot-overflow">+${overflowCount} not shown</div>` : ''}
          <div class="dot-legend-single">
            <span class="legend-dot" style="background:#e1ad57"></span>
            <span>● = ${escapeHtml(cd.unitLabel)} (${escapeHtml(cd.unitDetail)})</span>
          </div>
        </div>

        <div class="story-kpi-grid story-kpi-3">
          <div class="story-kpi-tile">
            <span class="kpi-label">Peak HR</span>
            <span class="kpi-value kpi-sm">${s.maxHr ? `${Math.round(s.maxHr)} bpm` : '--'}</span>
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">Best Streak</span>
            <span class="kpi-value kpi-sm">${s.longestStreakDays}d</span>
          </div>
          <div class="story-kpi-tile">
            <span class="kpi-label">Max Gap</span>
            <span class="kpi-value kpi-sm">${s.longestDroughtDays}d</span>
          </div>
        </div>

        <div class="tod-panel">
          <div class="tod-title">Clock Persona: <strong>${escapeHtml(s.timePersona.label)}</strong></div>
          ${todRows
            .map((r) => {
              const pct = Math.round((r.count / todTotal) * 100);
              return `
                <div class="tod-row">
                  <span class="tod-lbl">${r.label}</span>
                  <div class="tod-track"><div class="tod-fill" style="width:${pct}%;background:${r.color}"></div></div>
                  <span class="tod-pct">${pct}%</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderEasterEggsCard(card, state) {
  const s = card.data;
  const brutal = Boolean(state.brutalMode);
  const shownEggs = s.easterEggs.slice(0, 4);

  return `
    <div class="story-inner" style="--card-accent:#ee8a8a">
      ${renderStoryChrome(s.year, brutal ? 'ROAST MODE · UNLOCKED' : 'HONORABLE LETDOWNS', '#ee8a8a')}
      <div class="story-body">
        <div class="story-egg-header">
          <h2 class="egg-heading">${brutal ? 'Brutal Honesty Report' : 'Plot Twists & Letdowns'}</h2>
          <button type="button" class="brutal-toggle-chip ${brutal ? 'is-brutal' : ''}" data-action="toggle-brutal">
            ${brutal ? '🔥 Brutal ON' : '🌶 Tap for Brutal Mode'}
          </button>
        </div>

        <div class="egg-list">
          ${shownEggs
            .map(
              (egg) => `
            <div class="egg-card" style="--egg-accent:${escapeHtml(egg.accent)}">
              <div class="egg-meta">
                <span class="egg-tag" style="color:${escapeHtml(egg.accent)}">${escapeHtml(egg.tag)}</span>
                <span class="egg-stat">${escapeHtml(egg.stat)}</span>
              </div>
              <div class="egg-title">${escapeHtml(egg.title)}</div>
              <p class="egg-copy">${escapeHtml(brutal ? egg.brutalPunchline : egg.punchline)}</p>
            </div>
          `,
            )
            .join('')}
        </div>
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

function renderSummaryPosterCard(card, state) {
  const s = card.data;
  const { unitSystem } = state;
  const topSports = s.sports.slice(0, 3);
  const sc = s.speedComparison;
  const topEgg = s.easterEggs[0];

  return `
    <div class="story-inner story-poster" style="--card-accent:#58baa0">
      ${renderStoryChrome(`${s.year} RECAP`, 'CROSSLOOP WRAPPED', '#58baa0')}
      <div class="story-body">
        <div class="poster-persona">${escapeHtml(s.persona.title)}</div>
        <div class="poster-year-line">${s.totalSessions} workouts · ${formatDuration(s.totalMovingSec, { compact: true })} · ${formatDistance(s.totalDistanceKm, unitSystem)}</div>

        <div class="poster-sports">
          ${topSports
            .map((sp) => {
              const hasDist = sp.distanceKm > 0.05;
              const metricVal = hasDist
                ? formatDistance(sp.distanceKm, unitSystem, sp.key)
                : formatDuration(sp.movingSec, { compact: true });
              const delta =
                sp.yoy?.status === 'compared'
                  ? hasDist
                    ? formatDeltaPill(sp.yoy.distanceDeltaPct, 'dist')
                    : formatDeltaPill(sp.yoy.movingTimeDeltaPct, 'time')
                  : sp.yoy?.status === 'new_sport'
                    ? { text: 'NEW', dir: 'up' }
                    : null;
              return `
                <div class="poster-sport-row">
                  <div class="ps-left">
                    <span class="legend-dot" style="background:${escapeHtml(sp.accent)}"></span>
                    <span class="ps-name">${escapeHtml(sp.name)}</span>
                  </div>
                  <div class="ps-right">
                    <span class="ps-val">${escapeHtml(metricVal)}</span>
                    ${delta ? `<span class="yoy-pill yoy-${delta.dir}">${escapeHtml(delta.text)}</span>` : ''}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="poster-metrics-row">
          ${sc
            ? `<div class="poster-chip">
                <span class="kpi-label">vs Usain Bolt</span>
                <span class="poster-chip-val">${sc.boltPeakPct.toFixed(1)}%</span>
              </div>`
            : ''}
          <div class="poster-chip">
            <span class="kpi-label">Fuel Burned</span>
            <span class="poster-chip-val">${escapeHtml(s.calorieDots.totalDisplay)}</span>
          </div>
        </div>

        ${topEgg
          ? `<div class="poster-trophy">
              <span class="trophy-lbl">#1 Letdown Trophy</span>
              <span class="trophy-title">${escapeHtml(topEgg.title)}</span>
              <span class="trophy-stat">${escapeHtml(topEgg.stat)}</span>
              <p class="trophy-copy">${escapeHtml(state.brutalMode ? topEgg.brutalPunchline : topEgg.punchline)}</p>
            </div>`
          : ''}

        <div class="poster-dot-strip" aria-hidden="true">
          ${s.sessionDots.slice(0, 60).map((d) => `<span class="mini-pdot" style="background:${escapeHtml(d.color)}"></span>`).join('')}
        </div>
      </div>
      ${renderStoryFooter()}
    </div>
  `;
}

/**
 * Render any card descriptor into an HTML string for the interactive 9:16 Story Stage.
 */
export function renderCardDom(card, state = {}) {
  const safeState = {
    unitSystem: state.unitSystem || card.unitSystem || 'metric',
    brutalMode: Boolean(state.brutalMode),
    theme: state.theme || 'dark',
  };

  if (card.id === 'cover') return renderCoverCard(card, safeState);
  if (card.id === 'dots-overview') return renderDotsOverviewCard(card, safeState);
  if (card.id === 'speed-bolt') return renderSpeedBoltCard(card, safeState);
  if (card.id.startsWith('sport-')) return renderSportCard(card, safeState);
  if (card.id === 'yoy-compare') return renderYoyCompareCard(card, safeState);
  if (card.id === 'fuel-rhythm') return renderFuelRhythmCard(card, safeState);
  if (card.id === 'easter-eggs') return renderEasterEggsCard(card, safeState);
  return renderSummaryPosterCard(card, safeState);
}
