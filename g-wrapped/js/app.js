/**
 * Crossloop G-WRAPPED — Interactive 9:16 Story Player, All Cards Grid, & Export Controller.
 */

import { parseGarminCsv } from './csv-parser.js';
import { analyzeGarminData, pickDefaultYear } from './analytics.js';
import { buildStoryDeck, renderCardDom, escapeHtml } from './story-cards.js';
import { SAMPLE_GARMIN_CSV } from './sample-data.js';
import {
  shareCardToInstagramStory,
  downloadCardPng,
  copyCardImage,
  downloadAllCardsZip,
} from './story-exporter.js';

const SLIDE_DURATION_MS = 6500;
const STORAGE_KEYS = {
  theme: 'crossloop-gwrapped-theme',
  displayUnit: 'gw_display_unit_v1',
  fileUnit: 'gw_file_unit_v1',
};

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

const defaultLocaleUnit =
  typeof navigator !== 'undefined' && /^en-US$/i.test(navigator.language || '')
    ? 'imperial'
    : 'metric';
const initialTheme = readStorage(STORAGE_KEYS.theme) === 'light' ? 'light' : 'dark';
const storedDisplayUnit = readStorage(STORAGE_KEYS.displayUnit);
const storedFileUnit = readStorage(STORAGE_KEYS.fileUnit);
const initialDisplayUnit =
  storedDisplayUnit === 'imperial' || storedDisplayUnit === 'metric'
    ? storedDisplayUnit
    : defaultLocaleUnit;
const initialFileUnit =
  storedFileUnit === 'imperial' || storedFileUnit === 'metric'
    ? storedFileUnit
    : defaultLocaleUnit;

const state = {
  unitSystem: initialDisplayUnit,
  fileUnitSystem: initialFileUnit,
  brutalMode: false,
  theme: initialTheme,
};

const app = {
  rawCsvText: null,
  sourceLabel: '',
  isDemo: false,
  parsed: null,
  analysis: null,
  selectedYear: null,
  deck: [],
  currentIndex: 0,
  activeView: 'player',
  gridFilter: 'all',
  isPlaying: false,
  showSafeZone: false,
  isExporting: false,
  autoplayTimer: null,
  toastTimer: null,
  thumbObserver: null,
  swipeStartX: null,
  swipeStartY: null,
};

const dom = {
  uploadView: document.getElementById('upload-view'),
  wrappedView: document.getElementById('wrapped-view'),
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('csv-file-input'),
  demoBtn: document.getElementById('demo-btn'),
  uploadError: document.getElementById('upload-error'),
  resetUploadBtn: document.getElementById('reset-upload-btn'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeToggleLabel: document.getElementById('theme-toggle-label'),
  unitButtons: Array.from(document.querySelectorAll('[data-unit-btn]')),
  fileUnitButtons: Array.from(document.querySelectorAll('[data-file-unit-btn]')),

  yearPills: document.getElementById('year-pills'),
  datasetMeta: document.getElementById('dataset-meta'),
  viewTabs: Array.from(document.querySelectorAll('[data-view-tab]')),

  playerPanel: document.getElementById('player-panel'),
  gridPanel: document.getElementById('grid-panel'),

  stageFrame: document.getElementById('story-stage-frame'),
  storySrStatus: document.getElementById('story-sr-status'),
  storyProgress: document.getElementById('story-progress'),
  storyCardMount: document.getElementById('story-card-mount'),
  tapPrevBtn: document.getElementById('tap-prev-btn'),
  tapNextBtn: document.getElementById('tap-next-btn'),
  dotTooltip: document.getElementById('dot-tooltip'),
  igSafeOverlay: document.getElementById('ig-safe-overlay'),

  prevCardBtn: document.getElementById('prev-card-btn'),
  nextCardBtn: document.getElementById('next-card-btn'),
  playPauseBtn: document.getElementById('play-pause-btn'),
  stageCounter: document.getElementById('stage-counter'),

  panelCardTitle: document.getElementById('panel-card-title'),
  shareIgBtn: document.getElementById('share-ig-btn'),
  downloadPngBtn: document.getElementById('download-png-btn'),
  copyImgBtn: document.getElementById('copy-img-btn'),
  downloadZipBtn: document.getElementById('download-zip-btn'),
  zipProgressWrap: document.getElementById('zip-progress-wrap'),
  zipProgressFill: document.getElementById('zip-progress-fill'),
  zipProgressLabel: document.getElementById('zip-progress-label'),
  safeZoneToggle: document.getElementById('safe-zone-toggle'),
  safeZonePill: document.getElementById('safe-zone-pill'),
  brutalToggle: document.getElementById('brutal-toggle'),
  brutalPill: document.getElementById('brutal-pill'),

  gridFilters: document.getElementById('grid-filters'),
  cardsGrid: document.getElementById('cards-grid'),
  toast: document.getElementById('gw-toast'),
};

function getExportState() {
  return {
    unitSystem: state.unitSystem,
    brutalMode: state.brutalMode,
    theme: state.theme,
  };
}

function showToast(message, tone = 'info', durationMs = 3000) {
  if (!dom.toast) return;
  clearTimeout(app.toastTimer);
  dom.toast.textContent = message;
  dom.toast.className = `gw-toast is-visible${tone === 'success' ? ' is-success' : tone === 'error' ? ' is-error' : ''}`;
  app.toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, durationMs);
}

function showUploadError(message) {
  if (!dom.uploadError) return;
  if (!message) {
    dom.uploadError.hidden = true;
    dom.uploadError.textContent = '';
    return;
  }
  dom.uploadError.textContent = message;
  dom.uploadError.hidden = false;
}

function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = state.theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', state.theme === 'dark' ? '#111111' : '#e7e5e0');
  }
  if (dom.themeToggleLabel) {
    dom.themeToggleLabel.textContent = state.theme === 'dark' ? 'Light' : 'Dark';
  }
  if (dom.themeToggleBtn) {
    dom.themeToggleBtn.setAttribute(
      'aria-label',
      state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
    );
  }
  writeStorage(STORAGE_KEYS.theme, state.theme);
}

function syncUnitButtons() {
  for (const btn of dom.unitButtons) {
    const active = btn.dataset.unitBtn === state.unitSystem;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  for (const btn of dom.fileUnitButtons) {
    const active = btn.dataset.fileUnitBtn === state.fileUnitSystem;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function syncToggleControls() {
  dom.igSafeOverlay.hidden = !app.showSafeZone;
  dom.safeZoneToggle.classList.toggle('is-on', app.showSafeZone);
  dom.safeZoneToggle.setAttribute('aria-pressed', String(app.showSafeZone));
  dom.safeZonePill.textContent = app.showSafeZone ? 'ON' : 'OFF';

  dom.stageFrame.classList.toggle('is-brutal', state.brutalMode);
  dom.brutalToggle.classList.toggle('is-brutal-on', state.brutalMode);
  dom.brutalToggle.setAttribute('aria-pressed', String(state.brutalMode));
  dom.brutalPill.textContent = state.brutalMode ? 'ON' : 'OFF';
}

function stopAutoplay() {
  app.isPlaying = false;
  clearTimeout(app.autoplayTimer);
  app.autoplayTimer = null;
  if (dom.playPauseBtn) {
    dom.playPauseBtn.textContent = 'Play';
    dom.playPauseBtn.setAttribute('aria-pressed', 'false');
    dom.playPauseBtn.classList.remove('is-active');
  }
  renderProgressBars();
}

function scheduleAutoplayTick() {
  clearTimeout(app.autoplayTimer);
  if (!app.isPlaying || app.activeView !== 'player' || app.deck.length <= 1) return;
  app.autoplayTimer = window.setTimeout(() => {
    if (!app.isPlaying) return;
    if (app.currentIndex < app.deck.length - 1) {
      app.currentIndex++;
      renderStoryStage();
      scheduleAutoplayTick();
    } else {
      stopAutoplay();
    }
  }, SLIDE_DURATION_MS);
}

function toggleAutoplay() {
  if (app.isPlaying) {
    stopAutoplay();
    return;
  }
  if (app.currentIndex >= app.deck.length - 1 && app.deck.length > 1) {
    app.currentIndex = 0;
  }
  app.isPlaying = true;
  dom.playPauseBtn.textContent = 'Pause';
  dom.playPauseBtn.setAttribute('aria-pressed', 'true');
  dom.playPauseBtn.classList.add('is-active');
  renderStoryStage();
  scheduleAutoplayTick();
}

function hideDotTooltip() {
  if (dom.dotTooltip) {
    dom.dotTooltip.hidden = true;
    dom.dotTooltip.textContent = '';
  }
}

function showDotTooltip(text) {
  if (!dom.dotTooltip || !text) return;
  dom.dotTooltip.textContent = text;
  dom.dotTooltip.hidden = false;
}

function renderProgressBars() {
  if (!dom.storyProgress) return;
  const total = app.deck.length;
  dom.storyProgress.innerHTML = app.deck
    .map((_, idx) => {
      const cls =
        idx < app.currentIndex
          ? 'story-progress-seg is-done'
          : idx === app.currentIndex
            ? `story-progress-seg is-active${app.isPlaying ? ' is-playing' : ''}`
            : 'story-progress-seg';
      return `<div class="${cls}" style="--slide-duration:${SLIDE_DURATION_MS}ms"><div class="story-progress-fill"></div></div>`;
    })
    .join('');
  if (dom.stageCounter) {
    dom.stageCounter.textContent = total > 0 ? `${app.currentIndex + 1} / ${total}` : '0 / 0';
  }
}

function renderStoryStage() {
  hideDotTooltip();
  if (!app.deck.length) return;
  const card = app.deck[app.currentIndex];
  dom.storyCardMount.innerHTML = renderCardDom(card, getExportState());
  if (dom.panelCardTitle) {
    dom.panelCardTitle.textContent = card.title || card.label;
  }
  renderProgressBars();
  if (dom.storySrStatus) {
    dom.storySrStatus.textContent = `${card.title || card.label} · ${app.currentIndex + 1} of ${app.deck.length}`;
  }
  if (dom.prevCardBtn) dom.prevCardBtn.disabled = app.currentIndex === 0;
  if (dom.nextCardBtn) dom.nextCardBtn.disabled = app.currentIndex >= app.deck.length - 1;
}

function navigateStory(delta) {
  if (!app.deck.length) return;
  const next = Math.max(0, Math.min(app.deck.length - 1, app.currentIndex + delta));
  if (next === app.currentIndex) return;
  app.currentIndex = next;
  renderStoryStage();
  if (app.isPlaying) {
    scheduleAutoplayTick();
  }
}

function renderYearPills() {
  if (!app.analysis) return;
  dom.yearPills.innerHTML = app.analysis.years
    .map((year) => {
      const s = app.analysis.summariesByYear[year];
      const active = year === app.selectedYear;
      const yoyTag = s.hasComparison ? ` · vs ${s.prevYear}` : '';
      const label = `${year} (${s.totalSessions}${yoyTag})`;
      return `<button type="button" role="tab" aria-selected="${active}" class="pill-btn${active ? ' is-active' : ''}" data-year-btn="${escapeHtml(year)}">${escapeHtml(label)}</button>`;
    })
    .join('');

  if (dom.datasetMeta) {
    const skipped = app.parsed?.skippedRows ? ` · ${app.parsed.skippedRows} skipped` : '';
    const prefix = app.isDemo ? 'Demo dataset' : app.sourceLabel || 'Uploaded CSV';
    if (app.isDemo) {
      dom.datasetMeta.textContent = `${prefix} · ${app.analysis.totalActivities} activities${skipped}`;
    } else {
      const unitLabel = state.fileUnitSystem === 'imperial' ? 'mi/yd' : 'km/m';
      dom.datasetMeta.innerHTML = `${escapeHtml(`${prefix} · ${app.analysis.totalActivities} activities${skipped}`)} <button type="button" class="source-unit-btn" data-action="toggle-file-unit" title="Click if your Garmin CSV was exported in ${state.fileUnitSystem === 'imperial' ? 'metric' : 'imperial'} units">CSV: ${escapeHtml(unitLabel)}</button>`;
    }
  }
}

function buildFilterOptions() {
  const options = [{ key: 'all', label: 'All' }];
  const seen = new Set(['all']);
  const categoryLabels = {
    overview: 'Overview',
    speed: 'Speed',
    yoy: 'YoY',
    letdowns: 'Letdowns',
  };

  for (const card of app.deck) {
    if (seen.has(card.category)) continue;
    seen.add(card.category);
    if (categoryLabels[card.category]) {
      options.push({ key: card.category, label: categoryLabels[card.category] });
    } else if (card.category.startsWith('sport-') && card.sport) {
      options.push({ key: card.category, label: card.sport.name });
    } else {
      options.push({ key: card.category, label: card.label });
    }
  }
  return options;
}

function scaleGridThumbnail(container) {
  const scaler = container.querySelector('.grid-thumb-scaler');
  if (!scaler) return;
  const width = container.clientWidth;
  if (width > 0) {
    scaler.style.transform = `scale(${width / 360})`;
  }
}

function renderGrid() {
  if (!app.deck.length) return;
  const options = buildFilterOptions();
  if (!options.some((o) => o.key === app.gridFilter)) {
    app.gridFilter = 'all';
  }

  dom.gridFilters.innerHTML = options
    .map(
      (opt) =>
        `<button type="button" class="pill-btn${opt.key === app.gridFilter ? ' is-active' : ''}" data-filter-btn="${escapeHtml(opt.key)}">${escapeHtml(opt.label)}</button>`,
    )
    .join('');

  const filtered = app.deck
    .map((card, index) => ({ card, index }))
    .filter(({ card }) => app.gridFilter === 'all' || card.category === app.gridFilter);

  const exportState = getExportState();
  dom.cardsGrid.innerHTML = filtered
    .map(
      ({ card, index }) => `
        <article class="grid-card-item">
          <div role="button" tabindex="0" class="grid-thumb-btn" data-open-card="${index}" aria-label="Open ${escapeHtml(card.title)} in Story Player">
            <div class="grid-thumb-scaler" aria-hidden="true" inert>
              ${renderCardDom(card, exportState)}
            </div>
          </div>
          <div class="grid-card-meta">
            <div>
              <div class="grid-card-label">${escapeHtml(card.label)}</div>
              <div class="grid-card-index">Card ${index + 1} / ${app.deck.length}</div>
            </div>
            <button type="button" class="neu-btn neu-btn-sm neu-btn-icon" data-download-card="${index}" aria-label="Download ${escapeHtml(card.title)} PNG" title="Download PNG">
              &#8595;
            </button>
          </div>
        </article>
      `,
    )
    .join('');

  if (app.thumbObserver) {
    app.thumbObserver.disconnect();
  }
  const thumbs = Array.from(dom.cardsGrid.querySelectorAll('.grid-thumb-btn'));
  thumbs.forEach(scaleGridThumbnail);

  if (typeof ResizeObserver !== 'undefined') {
    app.thumbObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        scaleGridThumbnail(entry.target);
      }
    });
    thumbs.forEach((el) => app.thumbObserver.observe(el));
  }
}

function setActiveView(view) {
  app.activeView = view === 'grid' ? 'grid' : 'player';
  if (app.activeView === 'grid') {
    stopAutoplay();
  }
  for (const tab of dom.viewTabs) {
    const active = tab.dataset.viewTab === app.activeView;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  dom.playerPanel.hidden = app.activeView !== 'player';
  dom.gridPanel.hidden = app.activeView !== 'grid';
  if (app.activeView === 'grid') {
    renderGrid();
  } else {
    renderStoryStage();
  }
}

function rebuildDeck({ keepCardId = null } = {}) {
  if (!app.analysis || !app.selectedYear) return;
  const summary = app.analysis.summariesByYear[app.selectedYear];
  if (!summary) return;
  app.deck = buildStoryDeck(summary, { unitSystem: state.unitSystem });
  if (keepCardId) {
    const foundIdx = app.deck.findIndex((c) => c.id === keepCardId);
    app.currentIndex = foundIdx >= 0 ? foundIdx : 0;
  } else {
    app.currentIndex = Math.min(app.currentIndex, Math.max(0, app.deck.length - 1));
  }
  renderYearPills();
  if (app.activeView === 'player') {
    renderStoryStage();
  } else {
    renderGrid();
  }
}

function loadCsvText(csvText, { label = 'Activities.csv', isDemo = false, keepYear = null, keepCardId = null } = {}) {
  showUploadError('');
  const parseUnit = isDemo ? 'metric' : state.fileUnitSystem;
  let parsed;
  try {
    parsed = parseGarminCsv(csvText, { unitSystem: parseUnit });
  } catch (err) {
    showUploadError(err?.message || 'Could not parse this CSV file.');
    return false;
  }

  if (!parsed.activities.length) {
    showUploadError('No valid activities were found in this CSV. Check that you exported from Garmin Connect → Activities → Export CSV.');
    return false;
  }

  const analysis = analyzeGarminData(parsed, { unitSystem: state.unitSystem });
  if (!analysis.years.length) {
    showUploadError('Could not determine activity dates in this CSV.');
    return false;
  }

  app.rawCsvText = csvText;
  app.sourceLabel = label;
  app.isDemo = isDemo;
  app.parsed = parsed;
  app.analysis = analysis;
  app.selectedYear =
    keepYear && analysis.summariesByYear[keepYear]
      ? keepYear
      : pickDefaultYear(analysis);

  dom.uploadView.hidden = true;
  dom.wrappedView.hidden = false;
  dom.resetUploadBtn.hidden = false;

  stopAutoplay();
  rebuildDeck({ keepCardId });
  syncToggleControls();
  return true;
}

function reanalyzeForDisplayUnit() {
  if (!app.parsed) return;
  const keepCardId = app.deck[app.currentIndex]?.id || null;
  app.analysis = analyzeGarminData(app.parsed, { unitSystem: state.unitSystem });
  if (!app.analysis.summariesByYear[app.selectedYear]) {
    app.selectedYear = pickDefaultYear(app.analysis);
  }
  rebuildDeck({ keepCardId });
}

function resetToUploadView() {
  stopAutoplay();
  hideDotTooltip();
  app.rawCsvText = null;
  app.sourceLabel = '';
  app.isDemo = false;
  app.parsed = null;
  app.analysis = null;
  app.selectedYear = null;
  app.deck = [];
  app.currentIndex = 0;
  dom.fileInput.value = '';
  dom.wrappedView.hidden = true;
  dom.uploadView.hidden = false;
  dom.resetUploadBtn.hidden = true;
  showUploadError('');
}

function toggleBrutalMode() {
  state.brutalMode = !state.brutalMode;
  syncToggleControls();
  if (app.activeView === 'player') {
    renderStoryStage();
  } else {
    renderGrid();
  }
  showToast(state.brutalMode ? 'Brutal Honesty Mode ON' : 'Brutal Honesty Mode OFF', 'info', 2000);
}

function setExportBusy(busy) {
  app.isExporting = busy;
  dom.shareIgBtn.disabled = busy;
  dom.downloadPngBtn.disabled = busy;
  dom.copyImgBtn.disabled = busy;
  dom.downloadZipBtn.disabled = busy;
}

function updateZipProgress(progressArg, totalArg) {
  let done = 0;
  let total = app.deck.length || 1;
  if (typeof progressArg === 'object' && progressArg !== null) {
    done = progressArg.current ?? progressArg.done ?? progressArg.completed ?? 0;
    total = progressArg.total ?? total;
  } else if (typeof progressArg === 'number') {
    done = progressArg;
    if (typeof totalArg === 'number' && totalArg > 0) total = totalArg;
  }
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  dom.zipProgressWrap.hidden = false;
  dom.zipProgressFill.style.width = `${pct}%`;
  dom.zipProgressLabel.textContent = `Rendering Story ${done} of ${total} (${pct}%)`;
}

async function handleShareInstagram() {
  const card = app.deck[app.currentIndex];
  if (!card || app.isExporting) return;
  setExportBusy(true);
  try {
    const result = await shareCardToInstagramStory(card, getExportState(), app.currentIndex);
    if (result?.method === 'share') {
      showToast('Opened share sheet for Instagram Story', 'success');
    } else {
      showToast(`Saved ${result?.filename || 'Story PNG'} — upload to IG Stories`, 'success', 3800);
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      showToast('Share cancelled', 'info');
    } else {
      showToast(err?.message || 'Could not export this Story card', 'error', 4000);
    }
  } finally {
    setExportBusy(false);
  }
}

async function handleDownloadPng(index = app.currentIndex) {
  const card = app.deck[index];
  if (!card || app.isExporting) return;
  setExportBusy(true);
  try {
    const filename = await downloadCardPng(card, getExportState(), index);
    showToast(`Downloaded ${filename}`, 'success');
  } catch (err) {
    showToast(err?.message || 'Failed to download PNG', 'error', 4000);
  } finally {
    setExportBusy(false);
  }
}

async function handleCopyImage() {
  const card = app.deck[app.currentIndex];
  if (!card || app.isExporting) return;
  setExportBusy(true);
  try {
    const ok = await copyCardImage(card, getExportState());
    if (ok) {
      showToast('Copied 1080×1920 image to clipboard', 'success');
    } else {
      showToast('Clipboard image copy not supported here — use Download PNG', 'error', 4000);
    }
  } catch (err) {
    showToast(err?.message || 'Failed to copy image', 'error', 4000);
  } finally {
    setExportBusy(false);
  }
}

async function handleDownloadZip() {
  if (!app.deck.length || app.isExporting) return;
  setExportBusy(true);
  updateZipProgress(0, app.deck.length);
  try {
    const filename = await downloadAllCardsZip(app.deck, getExportState(), updateZipProgress);
    dom.zipProgressFill.style.width = '100%';
    dom.zipProgressLabel.textContent = `Done! Saved ${filename}`;
    showToast(`Downloaded ${filename}`, 'success', 3800);
    window.setTimeout(() => {
      if (!app.isExporting) dom.zipProgressWrap.hidden = true;
    }, 2400);
  } catch (err) {
    dom.zipProgressWrap.hidden = true;
    showToast(err?.message || 'Failed to build ZIP archive', 'error', 4000);
  } finally {
    setExportBusy(false);
  }
}

function handleFile(file) {
  if (!file) return;
  if (!/\.csv$/i.test(file.name) && file.type && !file.type.includes('csv') && !file.type.includes('text')) {
    showUploadError('Please choose a Garmin Connect .csv file.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const text = typeof reader.result === 'string' ? reader.result : '';
    const ok = loadCsvText(text, { label: file.name, isDemo: false });
    if (ok) {
      showToast(`Loaded ${app.analysis.totalActivities} activities from ${file.name}`, 'success');
    }
  };
  reader.onerror = () => {
    showUploadError('Could not read the selected file.');
  };
  reader.readAsText(file);
}

function bindEvents() {
  // Theme toggle
  dom.themeToggleBtn.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    if (app.analysis) {
      if (app.activeView === 'player') renderStoryStage();
      else renderGrid();
    }
  });

  // Display unit toggle (display-only: never re-parses the source CSV!)
  for (const btn of dom.unitButtons) {
    btn.addEventListener('click', () => {
      const nextUnit = btn.dataset.unitBtn === 'imperial' ? 'imperial' : 'metric';
      if (nextUnit === state.unitSystem) return;
      state.unitSystem = nextUnit;
      writeStorage(STORAGE_KEYS.displayUnit, nextUnit);
      syncUnitButtons();
      if (app.parsed) {
        reanalyzeForDisplayUnit();
        showToast(`Displaying in ${nextUnit === 'imperial' ? 'mi / yd / mph' : 'km / m / km/h'}`, 'info', 2200);
      }
    });
  }

  // Source CSV unit toggle on upload view
  for (const btn of dom.fileUnitButtons) {
    btn.addEventListener('click', () => {
      const nextFileUnit = btn.dataset.fileUnitBtn === 'imperial' ? 'imperial' : 'metric';
      if (nextFileUnit === state.fileUnitSystem) return;
      state.fileUnitSystem = nextFileUnit;
      writeStorage(STORAGE_KEYS.fileUnit, nextFileUnit);
      syncUnitButtons();
      showToast(`CSV source units set to ${nextFileUnit === 'imperial' ? 'Imperial (mi/yd)' : 'Metric (km/m)'}`, 'info', 2000);
    });
  }

  // Source CSV unit toggle in toolbar meta badge (re-parses user upload)
  if (dom.datasetMeta) {
    dom.datasetMeta.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="toggle-file-unit"]');
      if (!btn || !app.rawCsvText || app.isDemo) return;
      const nextFileUnit = state.fileUnitSystem === 'imperial' ? 'metric' : 'imperial';
      state.fileUnitSystem = nextFileUnit;
      writeStorage(STORAGE_KEYS.fileUnit, nextFileUnit);
      syncUnitButtons();
      const keepCardId = app.deck[app.currentIndex]?.id || null;
      loadCsvText(app.rawCsvText, {
        label: app.sourceLabel,
        isDemo: false,
        keepYear: app.selectedYear,
        keepCardId,
      });
      showToast(`Re-parsed CSV as ${nextFileUnit === 'imperial' ? 'Imperial (mi/yd)' : 'Metric (km/m)'}`, 'info', 2400);
    });
  }

  // Upload & Demo
  dom.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    handleFile(file);
  });

  dom.demoBtn.addEventListener('click', () => {
    const ok = loadCsvText(SAMPLE_GARMIN_CSV, { label: 'Demo dataset', isDemo: true });
    if (ok) {
      showToast(`Loaded ${app.analysis.totalActivities} synthetic demo activities`, 'success');
    }
  });

  dom.resetUploadBtn.addEventListener('click', resetToUploadView);

  // Drag & drop
  for (const evtName of ['dragenter', 'dragover']) {
    dom.dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.dropzone.classList.add('is-dragover');
    });
  }
  for (const evtName of ['dragleave', 'drop']) {
    dom.dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.dropzone.classList.remove('is-dragover');
    });
  }
  dom.dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    handleFile(file);
  });

  // Year switching
  dom.yearPills.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-year-btn]');
    if (!btn) return;
    const year = Number(btn.dataset.yearBtn);
    if (!Number.isFinite(year) || year === app.selectedYear) return;
    app.selectedYear = year;
    app.currentIndex = 0;
    stopAutoplay();
    rebuildDeck();
  });

  // View tabs
  for (const tab of dom.viewTabs) {
    tab.addEventListener('click', () => {
      setActiveView(tab.dataset.viewTab);
    });
  }

  // Story navigation
  dom.tapPrevBtn.addEventListener('click', () => navigateStory(-1));
  dom.tapNextBtn.addEventListener('click', () => navigateStory(1));
  dom.prevCardBtn.addEventListener('click', () => navigateStory(-1));
  dom.nextCardBtn.addEventListener('click', () => navigateStory(1));
  dom.playPauseBtn.addEventListener('click', toggleAutoplay);

  // In-card interactions: Brutal mode chip + interactive dot tooltips
  dom.storyCardMount.addEventListener('click', (e) => {
    const brutalBtn = e.target.closest('[data-action="toggle-brutal"]');
    if (brutalBtn) {
      e.stopPropagation();
      toggleBrutalMode();
      return;
    }
    const dot = e.target.closest('.unit-dot[data-tooltip]');
    if (dot) {
      e.stopPropagation();
      showDotTooltip(dot.dataset.tooltip);
      return;
    }
    hideDotTooltip();
  });

  dom.storyCardMount.addEventListener('pointerover', (e) => {
    const dot = e.target.closest('.unit-dot[data-tooltip]');
    if (dot) {
      showDotTooltip(dot.dataset.tooltip);
    }
  });
  dom.storyCardMount.addEventListener('pointerout', (e) => {
    if (e.target.closest('.unit-dot[data-tooltip]')) {
      hideDotTooltip();
    }
  });
  dom.storyCardMount.addEventListener('focusin', (e) => {
    const dot = e.target.closest('.unit-dot[data-tooltip]');
    if (dot) {
      showDotTooltip(dot.dataset.tooltip);
    }
  });
  dom.storyCardMount.addEventListener('focusout', (e) => {
    if (e.target.closest('.unit-dot[data-tooltip]')) {
      hideDotTooltip();
    }
  });

  // Hide tooltip when clicking anywhere on stage outside dots
  dom.stageFrame.addEventListener('click', (e) => {
    if (!e.target.closest('.unit-dot[data-tooltip]')) {
      hideDotTooltip();
    }
  });

  // Roving tabindex arrow-key navigation inside Year in Dots matrix
  dom.storyCardMount.addEventListener('keydown', (e) => {
    const currentDot = e.target.closest('button.unit-dot');
    if (!currentDot) return;
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const matrix = currentDot.closest('.dot-matrix');
    if (!matrix) return;
    const dots = Array.from(matrix.querySelectorAll('button.unit-dot'));
    const idx = dots.indexOf(currentDot);
    if (idx === -1 || dots.length === 0) return;

    const firstTop = dots[0].getBoundingClientRect().top;
    let cols = 0;
    for (const d of dots) {
      if (Math.abs(d.getBoundingClientRect().top - firstTop) < 4) cols++;
      else break;
    }
    cols = Math.max(1, cols);

    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % dots.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + dots.length) % dots.length;
    else if (e.key === 'ArrowDown') nextIdx = Math.min(dots.length - 1, idx + cols);
    else if (e.key === 'ArrowUp') nextIdx = Math.max(0, idx - cols);

    e.preventDefault();
    e.stopPropagation();
    currentDot.tabIndex = -1;
    dots[nextIdx].tabIndex = 0;
    dots[nextIdx].focus();
  });

  // Swipe gestures on stage
  dom.stageFrame.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      app.swipeStartX = e.touches[0].clientX;
      app.swipeStartY = e.touches[0].clientY;
    },
    { passive: true },
  );
  dom.stageFrame.addEventListener(
    'touchend',
    (e) => {
      if (app.swipeStartX === null || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - app.swipeStartX;
      const dy = e.changedTouches[0].clientY - app.swipeStartY;
      app.swipeStartX = null;
      app.swipeStartY = null;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        navigateStory(dx < 0 ? 1 : -1);
      }
    },
    { passive: true },
  );

  // Control panel toggles
  dom.safeZoneToggle.addEventListener('click', () => {
    app.showSafeZone = !app.showSafeZone;
    syncToggleControls();
  });
  dom.brutalToggle.addEventListener('click', toggleBrutalMode);

  // Export actions
  dom.shareIgBtn.addEventListener('click', handleShareInstagram);
  dom.downloadPngBtn.addEventListener('click', () => handleDownloadPng(app.currentIndex));
  dom.copyImgBtn.addEventListener('click', handleCopyImage);
  dom.downloadZipBtn.addEventListener('click', handleDownloadZip);

  // Grid filter & card actions
  dom.gridFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter-btn]');
    if (!btn) return;
    app.gridFilter = btn.dataset.filterBtn;
    renderGrid();
  });

  dom.cardsGrid.addEventListener('click', (e) => {
    const dlBtn = e.target.closest('[data-download-card]');
    if (dlBtn) {
      e.stopPropagation();
      handleDownloadPng(Number(dlBtn.dataset.downloadCard));
      return;
    }
    const openBtn = e.target.closest('[data-open-card]');
    if (openBtn) {
      app.currentIndex = Number(openBtn.dataset.openCard);
      setActiveView('player');
    }
  });

  dom.cardsGrid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ' && e.code !== 'Space') return;
    const openBtn = e.target.closest('[data-open-card]');
    if (!openBtn) return;
    e.preventDefault();
    app.currentIndex = Number(openBtn.dataset.openCard);
    setActiveView('player');
  });

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (dom.wrappedView.hidden || app.activeView !== 'player') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      navigateStory(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateStory(-1);
    } else if (e.key === ' ' || e.code === 'Space') {
      if (tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      toggleAutoplay();
    } else if (e.key === 'Escape') {
      hideDotTooltip();
    }
  });
}

applyTheme(state.theme);
syncUnitButtons();
syncToggleControls();
bindEvents();
