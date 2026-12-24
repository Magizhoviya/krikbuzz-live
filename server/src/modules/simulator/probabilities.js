// Weights tuned for realistic T20 scoring (~8.2–9.0 RPO, ~6–8 wickets per innings).
const OUTCOME_TABLE = [
  {
    key: 'dot',
    weight: 28,
    build: () => ({ extrasType: 'none', runs: 0, extras: 0, wicket: false }),
  },
  {
    key: 'single',
    weight: 30,
    build: () => ({ extrasType: 'none', runs: 1, extras: 0, wicket: false }),
  },
  {
    key: 'two',
    weight: 9,
    build: () => ({ extrasType: 'none', runs: 2, extras: 0, wicket: false }),
  },
  {
    key: 'three',
    weight: 1,
    build: () => ({ extrasType: 'none', runs: 3, extras: 0, wicket: false }),
  },
  {
    key: 'four',
    weight: 11,
    build: () => ({ extrasType: 'none', runs: 4, extras: 0, wicket: false }),
  },
  {
    key: 'six',
    weight: 6,
    build: () => ({ extrasType: 'none', runs: 6, extras: 0, wicket: false }),
  },
  {
    key: 'wicket',
    weight: 5,
    build: (rng) => ({
      extrasType: 'none',
      runs: 0,
      extras: 0,
      wicket: true,
      dismissalType: pickWeighted(DISMISSAL_TYPES, rng).type,
    }),
  },
  {
    key: 'wide',
    weight: 4,
    build: (rng) => ({
      extrasType: 'wide',
      runs: 0,
      extras: rng() < 0.9 ? 1 : 2,
      wicket: false,
    }),
  },
  {
    key: 'noball',
    weight: 2,
    build: (rng) => {
      const r = rng();
      const batRuns = r < 0.45 ? 0 : r < 0.72 ? 1 : r < 0.85 ? 2 : r < 0.95 ? 4 : 6;
      return { extrasType: 'noball', runs: batRuns, extras: 1, wicket: false };
    },
  },
  {
    key: 'bye',
    weight: 1.5,
    build: (rng) => ({
      extrasType: 'bye',
      runs: 0,
      extras: rng() < 0.75 ? 1 : rng() < 0.92 ? 2 : 4,
      wicket: false,
    }),
  },
  {
    key: 'legbye',
    weight: 2.5,
    build: (rng) => ({
      extrasType: 'legbye',
      runs: 0,
      extras: rng() < 0.78 ? 1 : rng() < 0.94 ? 2 : 4,
      wicket: false,
    }),
  },
];

const DISMISSAL_TYPES = [
  { type: 'caught', weight: 52 },
  { type: 'bowled', weight: 22 },
  { type: 'lbw', weight: 14 },
  { type: 'run_out', weight: 8 },
  { type: 'stumped', weight: 4 },
];

function pickWeighted(items, rng) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let target = rng() * total;
  for (const item of items) {
    target -= item.weight;
    if (target <= 0) return item;
  }
  return items[items.length - 1];
}

export function generateOutcome({ rng = Math.random, isDeathOvers = false } = {}) {
  // Slight late-innings lift in boundaries and wickets without breaking realism.
  const table = isDeathOvers
    ? OUTCOME_TABLE.map((entry) => {
        if (entry.key === 'four' || entry.key === 'six')
          return { ...entry, weight: entry.weight + 2 };
        if (entry.key === 'wicket') return { ...entry, weight: entry.weight + 1.5 };
        if (entry.key === 'dot') return { ...entry, weight: Math.max(18, entry.weight - 5) };
        return entry;
      })
    : OUTCOME_TABLE;

  const chosen = pickWeighted(table, rng);
  return chosen.build(rng);
}
