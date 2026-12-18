import type { SaveGameV1 } from '../schemas/index.ts';

/**
 * Driver progression derived from real save stats (completed contracts,
 * best ratings, credits balance). Nothing is stored separately, so the
 * level can never disagree with the save game.
 */
export interface DriverProgression {
  level: number;
  xp: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPct: number;
  completedContracts: number;
  title: string;
}

const RATING_XP: Record<string, number> = { S: 400, A: 300, B: 200, C: 120 };
const TITLES = [
  'Depot Runner',
  'Pass Apprentice',
  'Shelf-Road Driver',
  'Hairpin Specialist',
  'High-Pass Veteran',
  'Zoji La Legend',
];

export function computeDriverProgression(
  saveGame: SaveGameV1,
): DriverProgression {
  const completedContracts = saveGame.completedMissionIds.length;
  let xp = completedContracts * 250;
  for (const rating of Object.values(saveGame.bestMissionRatings)) {
    xp += RATING_XP[rating] ?? 0;
  }
  // Credits are a weak signal (they go down when spent); count a capped
  // slice so progression mostly reflects driving, not hoarding.
  xp += Math.min(1500, Math.floor(Math.max(0, saveGame.credits) / 10));

  // Level curve: each level costs 600 + 250*(level-1) XP.
  let level = 1;
  let remaining = xp;
  let cost = 600;
  while (remaining >= cost && level < 30) {
    remaining -= cost;
    level++;
    cost = 600 + 250 * (level - 1);
  }
  return {
    level,
    xp,
    xpIntoLevel: remaining,
    xpForNextLevel: cost,
    progressPct: Math.max(0, Math.min(100, (remaining / cost) * 100)),
    completedContracts,
    title: TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 3))],
  };
}
