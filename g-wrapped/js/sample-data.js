/**
 * 100% synthetic, fictional 2-year Garmin Connect Activities CSV dataset
 * used exclusively for the interactive Demo Mode on crossloop.app/g-wrapped/.
 *
 * Includes realistic Garmin CSV quirks & triggers every analytics feature:
 * - Multi-year coverage (Oct–Dec 2025 partial baseline + full Jan–Dec 2026)
 * - Running (incl. an unescaped-quote race title, a GPS speed spike, a tiny
 *   pocket-start activity, and a 194 bpm peak HR effort)
 * - Pool Swim in meters (surge in 2026 + realistic wall-rest idle time)
 * - Cycling with decimal speeds (< 44.72 km/h, low 2026 count -> Dust Collector)
 * - Walking (with 0.0 Aerobic TE rows)
 * - Strength Training (no distance, thousands-comma calories)
 * - Hiking (2 sessions in 2025, 0 in 2026 -> Ghosted Sport)
 * - Leading apostrophe on Body Battery Drain ("'-12") and "--" null cells
 */

const CSV_HEADER = [
  'Activity Type',
  'Date',
  'Favorite',
  'Title',
  'Distance',
  'Calories',
  'Time',
  'Avg HR',
  'Max HR',
  'Aerobic TE',
  'Avg Run Cadence',
  'Max Run Cadence',
  'Avg Pace',
  'Best Pace',
  'Total Ascent',
  'Total Descent',
  'Avg Stride Length',
  'Steps',
  'Total Strokes',
  'Avg. Swolf',
  'Moving Time',
  'Elapsed Time',
  'Body Battery Drain',
  'Number of Laps',
].join(',');

function pad2(n) {
  return String(n).padStart(2, '0');
}

function fmtHms(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(r)}`;
}

function fmtPace(secPerUnit) {
  const s = Math.max(1, Math.round(secPerUnit));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${pad2(r)}`;
}

function fmtCommaInt(n) {
  return n >= 1000 ? `"${Math.round(n).toLocaleString('en-US')}"` : String(Math.round(n));
}

function buildRow({
  type,
  date,
  favorite = false,
  title,
  rawTitle = null,
  distance = '--',
  calories = '--',
  timeSec = 0,
  timeOverride = null,
  avgHr = '--',
  maxHr = '--',
  aerobicTe = '--',
  avgCadence = '--',
  maxCadence = '--',
  avgPaceOrSpeed = '--',
  bestPaceOrSpeed = '--',
  ascent = '--',
  descent = '--',
  stride = '--',
  steps = '--',
  strokes = '--',
  swolf = '--',
  movingSec = null,
  elapsedSec = null,
  bbDrain = null,
  laps = '--',
}) {
  const safeTitle = rawTitle !== null ? rawTitle : `"${title}"`;
  const timeStr = timeOverride || fmtHms(timeSec);
  const movStr = fmtHms(movingSec !== null ? movingSec : timeSec);
  const elapStr = fmtHms(elapsedSec !== null ? elapsedSec : timeSec);
  const bbStr = bbDrain !== null ? `"'-${Math.abs(bbDrain)}"` : '--';
  const calStr = typeof calories === 'number' ? fmtCommaInt(calories) : calories;
  const stepStr = typeof steps === 'number' ? fmtCommaInt(steps) : steps;
  const strokeStr = typeof strokes === 'number' ? fmtCommaInt(strokes) : strokes;

  return [
    type,
    date,
    favorite ? 'true' : 'false',
    safeTitle,
    distance,
    calStr,
    timeStr,
    avgHr,
    maxHr,
    aerobicTe,
    avgCadence,
    maxCadence,
    avgPaceOrSpeed,
    bestPaceOrSpeed,
    ascent,
    descent,
    stride,
    stepStr,
    strokeStr,
    swolf,
    movStr,
    elapStr,
    bbStr,
    laps,
  ].join(',');
}

function generateSyntheticGarminCsv() {
  const rows = [];

  // ── 2025 Partial Baseline (Oct–Dec, 16 workouts) ────────────────────────
  const run2025Dates = [
    ['2025-10-04 07:45:00', 8.2, 315, 272, 152, 174, 3.3, 'Coastal Tempo'],
    ['2025-10-12 08:10:00', 10.6, 326, 281, 155, 178, 3.5, 'Harbor Park Loop'],
    ['2025-10-25 07:30:00', 16.4, 338, 288, 160, 182, 4.1, 'Autumn Long Run'],
    ['2025-11-08 08:05:00', 9.5, 320, 274, 154, 176, 3.4, 'Breakwater Easy'],
    ['2025-11-22 09:00:00', 11.4, 302, 258, 169, 188, 4.3, null], // Unescaped quote race title
    ['2025-12-06 08:30:00', 7.8, 332, 284, 148, 169, 3.0, 'Winter Base Run'],
    ['2025-12-19 17:40:00', 6.4, 322, 276, 150, 171, 2.8, 'Twilight Shakeout'],
  ];

  for (const [date, km, avgP, bestP, avgHr, maxHr, te, title] of run2025Dates) {
    const mov = Math.round(km * avgP);
    const isQuoteRace = title === null;
    rows.push(
      buildRow({
        type: 'Running',
        date,
        favorite: isQuoteRace,
        title: title || '',
        rawTitle: isQuoteRace ? '"Harbor City 10K "Midnight Loop"."' : null,
        distance: km.toFixed(2),
        calories: Math.round(km * 66),
        timeSec: mov,
        avgHr,
        maxHr,
        aerobicTe: te.toFixed(1),
        avgCadence: 174,
        maxCadence: 190,
        avgPaceOrSpeed: fmtPace(avgP),
        bestPaceOrSpeed: fmtPace(bestP),
        ascent: Math.round(km * 8),
        descent: Math.round(km * 8),
        stride: '1.08',
        steps: Math.round(km * 1020),
        movingSec: mov,
        elapsedSec: mov + 75,
        bbDrain: Math.round(km * 1.1),
      }),
    );
  }

  // 2 swims in 2025 (sets up huge 2026 swim surge!)
  const swim2025 = [
    ['2025-10-18 12:15:00', 600, 138, 960, 1420],
    ['2025-11-15 12:20:00', 750, 136, 1140, 1760],
  ];
  for (const [date, meters, avgP100, mov, elap] of swim2025) {
    rows.push(
      buildRow({
        type: 'Pool Swim',
        date,
        title: 'Lunch Lap Swim',
        distance: fmtCommaInt(meters),
        calories: Math.round(meters * 0.28),
        timeSec: elap,
        avgHr: 126,
        maxHr: 148,
        aerobicTe: '2.1',
        avgPaceOrSpeed: fmtPace(avgP100),
        bestPaceOrSpeed: fmtPace(avgP100 - 18),
        strokes: Math.round(meters * 0.78),
        swolf: 39,
        movingSec: mov,
        elapsedSec: elap,
        bbDrain: 8,
        laps: Math.round(meters / 25),
      }),
    );
  }

  // 3 cycling rides in 2025 (decimal speeds)
  const bike2025 = [
    ['2025-10-09 16:45:00', 34.2, 26.8, 39.6, 'Bayview Spin'],
    ['2025-11-02 09:20:00', 48.5, 27.4, 41.2, 'Ridge Loop Ride'],
    ['2025-12-11 16:30:00', 28.0, 25.9, 37.8, 'Sunset Roll'],
  ];
  for (const [date, km, avgSpd, maxSpd, title] of bike2025) {
    const mov = Math.round((km / avgSpd) * 3600);
    rows.push(
      buildRow({
        type: 'Cycling',
        date,
        title,
        distance: km.toFixed(2),
        calories: Math.round(km * 24),
        timeSec: mov,
        avgHr: 138,
        maxHr: 168,
        aerobicTe: '3.2',
        avgPaceOrSpeed: avgSpd.toFixed(1),
        bestPaceOrSpeed: maxSpd.toFixed(1),
        ascent: Math.round(km * 7),
        descent: Math.round(km * 7),
        movingSec: mov,
        elapsedSec: mov + 240,
        bbDrain: 14,
      }),
    );
  }

  // 2 hikes in 2025, 0 in 2026 -> Ghosted Sport!
  rows.push(
    buildRow({
      type: 'Hiking',
      date: '2025-10-20 09:00:00',
      title: 'Pine Trail Ridge',
      distance: '9.40',
      calories: 640,
      timeSec: 7800,
      avgHr: 118,
      maxHr: 144,
      aerobicTe: '2.4',
      avgPaceOrSpeed: '13:50',
      bestPaceOrSpeed: '9:10',
      ascent: 420,
      descent: 415,
      steps: 12450,
      movingSec: 6900,
      elapsedSec: 8400,
      bbDrain: 16,
    }),
    buildRow({
      type: 'Hiking',
      date: '2025-11-30 10:15:00',
      title: 'Cedar Overlook',
      distance: '7.10',
      calories: 510,
      timeSec: 5900,
      avgHr: 114,
      maxHr: 139,
      aerobicTe: '2.0',
      avgPaceOrSpeed: '13:51',
      bestPaceOrSpeed: '9:35',
      ascent: 310,
      descent: 305,
      steps: 9680,
      movingSec: 5400,
      elapsedSec: 6300,
      bbDrain: 12,
    }),
  );

  // 2 strength sessions in 2025
  rows.push(
    buildRow({
      type: 'Strength Training',
      date: '2025-11-05 18:10:00',
      title: 'Upper Body Basics',
      calories: 295,
      timeSec: 2700,
      avgHr: 109,
      maxHr: 138,
      aerobicTe: '0.6',
      movingSec: 2700,
      elapsedSec: 3100,
      bbDrain: 6,
    }),
    buildRow({
      type: 'Strength Training',
      date: '2025-12-14 17:50:00',
      title: 'Lower Body Foundation',
      calories: 340,
      timeSec: 3000,
      avgHr: 115,
      maxHr: 146,
      aerobicTe: '1.1',
      movingSec: 3000,
      elapsedSec: 3350,
      bbDrain: 7,
    }),
  );

  // ── 2026 Full Year (94 workouts, incl. a 19-day hibernation gap in July) ─
  // 28 regular runs + 1 tiny pocket-start + 1 GPS-spike interval + 1 high-HR race
  const runSchedule = [
    [1, 3, 6.2, 326, 268, 151, 173, 'New Year Shakeout'],
    [1, 10, 7.5, 322, 264, 153, 175, 'Canal Path Run'],
    [1, 18, 5.8, 330, 272, 147, 168, 'Easy Recovery Loop'],
    [1, 26, 8.1, 318, 255, 157, 179, 'Tempo Build'],
    [2, 2, 6.8, 324, 262, 150, 171, 'Foggy Morning Miles'],
    [2, 11, 8.4, 315, 248, 159, 181, 'Park Perimeter'],
    [2, 20, 7.2, 320, 256, 154, 177, 'Lunch Strides'],
    [3, 1, 9.0, 312, 245, 160, 182, 'Spring Opener'],
    [3, 12, 6.5, 321, 260, 152, 173, 'Riverside Easy'],
    [3, 21, 10.2, 316, 242, 163, 186, 'Pier Progression'],
    [4, 2, 7.4, 314, 250, 156, 178, 'Track Warmup Loop'],
    [4, 13, 8.8, 310, 244, 160, 183, 'Harbor Breeze'],
    [4, 25, 6.0, 325, 264, 148, 170, 'Coffee Run'],
    [5, 6, 9.3, 308, 238, 162, 185, 'Midweek Threshold'],
    [5, 19, 11.2, 318, 249, 164, 188, 'Peak Spring Long Run'],
    [6, 3, 6.9, 319, 254, 155, 176, 'Sunrise Cruise'],
    [6, 16, 7.6, 313, 246, 158, 179, 'Seaside Out & Back'],
    [6, 29, 5.4, 328, 266, 149, 171, 'Pre-Break Jog'],
    // Note: 19-day gap between July 2 and July 22 (no workouts of any sport!)
    [7, 23, 5.1, 336, 274, 153, 175, 'Post-Vacation Return'],
    [8, 5, 7.0, 319, 252, 156, 178, 'Dusk Tempo'],
    [8, 18, 8.3, 311, 241, 161, 184, 'Boardwalk Repeats'],
    [9, 4, 6.7, 316, 249, 155, 177, 'Early Autumn Miles'],
    [9, 17, 9.1, 307, 236, 165, 187, 'Fast Finish 9K'],
    [10, 8, 7.8, 312, 244, 158, 180, 'Golden Hour Run'],
    [10, 22, 8.6, 305, 232, 167, 194, 'City 5K Time Trial'], // Bear-chase HR (194 bpm)
    [11, 6, 7.2, 314, 247, 156, 178, 'Crisp Morning Loop'],
    [11, 20, 6.4, 320, 258, 152, 174, 'Steady State'],
    [12, 10, 8.0, 309, 239, 159, 182, 'Year-End Stride'],
  ];

  for (const [m, d, km, avgP, bestP, avgHr, maxHr, title] of runSchedule) {
    const mov = Math.round(km * avgP);
    const isGpsSpike = title === 'Boardwalk Repeats';
    rows.push(
      buildRow({
        type: 'Running',
        date: `2026-${pad2(m)}-${pad2(d)} 07:${pad2((d * 3) % 55)}:00`,
        favorite: title === 'City 5K Time Trial',
        title,
        distance: km.toFixed(2),
        calories: Math.round(km * 65),
        timeSec: mov,
        avgHr,
        maxHr,
        aerobicTe: maxHr >= 190 ? '4.4' : '3.3',
        avgCadence: 176,
        maxCadence: 194,
        avgPaceOrSpeed: fmtPace(avgP),
        bestPaceOrSpeed: isGpsSpike ? '1:18' : fmtPace(bestP), // GPS spike ~46.2 km/h (>100% Bolt!)
        ascent: Math.round(km * 7),
        descent: Math.round(km * 7),
        stride: '1.11',
        steps: Math.round(km * 1005),
        movingSec: mov,
        elapsedSec: mov + 90,
        bbDrain: Math.round(km * 1.15),
      }),
    );
  }

  // Tiny pocket-start run (Almond Deficit trigger)
  rows.push(
    buildRow({
      type: 'Running',
      date: '2026-04-19 18:42:00',
      title: 'Accidental Pocket Start',
      distance: '0.12',
      calories: 8,
      timeSec: 49,
      timeOverride: '00:00:49.2',
      avgHr: 96,
      maxHr: 104,
      aerobicTe: '0.0',
      avgCadence: 112,
      maxCadence: 140,
      avgPaceOrSpeed: '6:50',
      bestPaceOrSpeed: '5:55',
      ascent: 0,
      descent: 0,
      steps: 94,
      movingSec: 49,
      elapsedSec: 52,
      bbDrain: 1,
    }),
  );

  // 34 Pool Swims in 2026 (high wall-rest idle ratio ~46% -> Pool Wall Philosopher!)
  let swimIdx = 0;
  for (let m = 1; m <= 12; m++) {
    const days = m === 7 ? [1, 25] : m === 12 ? [3, 15, 22] : [4, 15, 27];
    for (const d of days) {
      if (m === 7 && d > 2 && d < 22) continue;
      if (swimIdx >= 34) break;
      const meters = 700 + (swimIdx % 5) * 150; // 700m–1300m
      const avgP100 = 128 - (swimIdx % 4) * 3;
      const mov = Math.round((meters / 100) * avgP100);
      const elap = Math.round(mov * 1.88); // ~47% idle wall-leaning!
      const hour = swimIdx % 3 === 0 ? 7 : 12;
      rows.push(
        buildRow({
          type: 'Pool Swim',
          date: `2026-${pad2(m)}-${pad2(d)} ${pad2(hour)}:${pad2((swimIdx * 7) % 50)}:00`,
          title: swimIdx % 4 === 0 ? '25m Drill Sets' : 'Lap Pool Session',
          distance: fmtCommaInt(meters),
          calories: Math.round(meters * 0.29),
          timeSec: elap,
          avgHr: 129 + (swimIdx % 8),
          maxHr: 152 + (swimIdx % 10),
          aerobicTe: (2.2 + (swimIdx % 4) * 0.3).toFixed(1),
          avgPaceOrSpeed: fmtPace(avgP100),
          bestPaceOrSpeed: fmtPace(avgP100 - 16),
          strokes: Math.round(meters * 0.74),
          swolf: 36 + (swimIdx % 4),
          movingSec: mov,
          elapsedSec: elap,
          bbDrain: 9 + (swimIdx % 5),
          laps: Math.round(meters / 25),
        }),
      );
      swimIdx++;
    }
  }

  // 2 Cycling rides in early 2026 (Dust Collector + Bike Slower Than Bolt!)
  rows.push(
    buildRow({
      type: 'Cycling',
      date: '2026-02-07 10:00:00',
      title: 'Coastal Headwind Spin',
      distance: '24.50',
      calories: 590,
      timeSec: 3420,
      avgHr: 136,
      maxHr: 164,
      aerobicTe: '2.9',
      avgPaceOrSpeed: '25.8',
      bestPaceOrSpeed: '38.4',
      ascent: 185,
      descent: 185,
      movingSec: 3420,
      elapsedSec: 3810,
      bbDrain: 12,
    }),
    buildRow({
      type: 'Cycling',
      date: '2026-03-08 11:15:00',
      title: 'Coffee Shop Loop',
      distance: '19.80',
      calories: 475,
      timeSec: 2880,
      avgHr: 129,
      maxHr: 155,
      aerobicTe: '2.4',
      avgPaceOrSpeed: '24.8',
      bestPaceOrSpeed: '36.9',
      ascent: 140,
      descent: 140,
      movingSec: 2880,
      elapsedSec: 3290,
      bbDrain: 9,
    }),
  );

  // 14 Strength Training sessions (no distance, big calorie/step-free rows)
  const strengthDates = [
    [1, 6], [1, 22], [2, 14], [3, 4], [3, 25], [4, 9], [5, 12],
    [6, 9], [8, 11], [9, 10], [10, 14], [11, 11], [11, 28], [12, 18],
  ];
  strengthDates.forEach(([m, d], idx) => {
    const mov = 2700 + (idx % 3) * 420;
    rows.push(
      buildRow({
        type: 'Strength Training',
        date: `2026-${pad2(m)}-${pad2(d)} 18:15:00`,
        title: idx % 2 === 0 ? 'Hybrid Strength Circuit' : 'Kettlebell & Core',
        calories: 320 + (idx % 4) * 45,
        timeSec: mov,
        avgHr: 116 + (idx % 12),
        maxHr: 148 + (idx % 14),
        aerobicTe: idx === 5 ? '0.0' : '1.4',
        movingSec: mov,
        elapsedSec: mov + 480,
        bbDrain: 8,
      }),
    );
  });

  // 15 Walking sessions (includes several 0.0 Aerobic TE rows for Garmin Shade!)
  const walkDates = [
    [1, 14], [2, 24], [3, 18], [4, 28], [5, 24], [6, 22], [7, 2],
    [7, 22], [8, 25], [9, 24], [10, 3], [10, 29], [11, 16], [12, 6], [12, 27],
  ];
  walkDates.forEach(([m, d], idx) => {
    const km = 3.2 + (idx % 4) * 0.9;
    const mov = Math.round(km * 705);
    const isZeroTe = idx % 3 === 0;
    rows.push(
      buildRow({
        type: 'Walking',
        date: `2026-${pad2(m)}-${pad2(d)} ${idx % 2 === 0 ? '19:05' : '13:10'}:00`,
        title: idx % 2 === 0 ? 'Sunset Stroll' : 'Lunch Walk',
        distance: km.toFixed(2),
        calories: Math.round(km * 48),
        timeSec: mov,
        avgHr: 94 + (idx % 8),
        maxHr: 112 + (idx % 10),
        aerobicTe: isZeroTe ? '0.0' : '0.4',
        avgPaceOrSpeed: '11:45',
        bestPaceOrSpeed: '9:50',
        ascent: 18,
        descent: 18,
        steps: Math.round(km * 1280),
        movingSec: mov,
        elapsedSec: mov + 120,
        bbDrain: 3,
      }),
    );
  });

  // Add one extra monster-calorie demo session (comma-formatted calories > 1,000)
  rows.push(
    buildRow({
      type: 'Running',
      date: '2026-10-16 06:45:00',
      favorite: true,
      title: 'Sunrise Half-Day Trail',
      distance: '14.80',
      calories: 1085,
      timeSec: 5220,
      avgHr: 158,
      maxHr: 181,
      aerobicTe: '4.1',
      avgCadence: 170,
      maxCadence: 186,
      avgPaceOrSpeed: '5:53',
      bestPaceOrSpeed: '4:42',
      ascent: 380,
      descent: 375,
      stride: '1.02',
      steps: 14920,
      movingSec: 5220,
      elapsedSec: 5460,
      bbDrain: 24,
    }),
  );

  // Add BOM + CRLF to mirror real Garmin Connect exports
  return `\uFEFF${[CSV_HEADER, ...rows].join('\r\n')}\r\n`;
}

export const SAMPLE_GARMIN_CSV = generateSyntheticGarminCsv();
