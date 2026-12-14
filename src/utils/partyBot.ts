/**
 * Bots for the party games. A bot decides what to aim at from what any player at the table could see (the score,
 * the shots already fired, which of them hit), then throws a real aimed dart with the spread of its level, so it
 * misses the way a person of that skill does. The rules themselves stay in partyGames.ts.
 */

import type { BotLevel } from "@/types/game";
import { BOT_LEVEL_RANGES, x01AimFor } from "@/utils/botPlayer";
import { spreadForAverage, throwAimedDart } from "@/utils/botAim";
import { SEGMENTS_CLOCKWISE } from "@/utils/dartboardGeometry";
import {
  CLOCK_TARGETS, RING_LAYERS, allCells, cellMultiplier, cellNumber, roundTargetsFor, seaCell,
  type PartyState,
} from "@/utils/partyGames";

export interface PartyAim {
  base: number;
  multiplier: 1 | 2 | 3;
}

/** How often a bot goes on hunting around a hit instead of firing at open water. */
const HUNT_CHANCE: Record<BotLevel, number> = { easy: 0.5, medium: 0.7, hard: 0.85, elite: 0.95, legendary: 1 };

/** The spread (mm) of a bot's darts: the one of the middle of its level's average range. */
export function partyBotSpread(level: BotLevel): number {
  const [min, max] = BOT_LEVEL_RANGES[level];
  return spreadForAverage((min + max) / 2);
}

/**
 * Battleship: a field the bot fires at. It never shoots at its own ships. It goes after the neighbours (along the ring
 * and through the rings of the same number) of a ship that is hit but not sunk yet, then after numbers announced as
 * hot, and otherwise fires into open water. It only uses what the whole table has seen.
 */
function battleshipAim(state: PartyState, level: BotLevel, random: () => number): PartyAim {
  const { grid, bullSalvo } = state.options.battleship;
  if (bullSalvo && random() < 0.12) return { base: 25, multiplier: 2 };
  const me = state.players[state.current];
  const mine = new Set(me.ships.flat());
  const all = allCells(grid);
  const unshot = all.filter((c) => !state.shots.includes(c));
  const open = unshot.filter((c) => !mine.has(c));
  const pool = open.length > 0 ? open : unshot.length > 0 ? unshot : all;
  const board = SEGMENTS_CLOCKWISE;
  const lead: string[] = [];
  for (const cell of state.shots) {
    if (seaCell(state, cell) !== "hit") continue;
    const at = board.indexOf(cellNumber(cell));
    const layer = cell.replace(/^\d+/, "");
    const near = [
      `${board[(at + 1) % board.length]}${layer}`,
      `${board[(at + board.length - 1) % board.length]}${layer}`,
      ...(grid === "rings" ? RING_LAYERS.map((l) => `${cellNumber(cell)}${l}`) : []),
    ];
    for (const neighbour of near) if (pool.includes(neighbour)) lead.push(neighbour);
  }
  const hot = pool.filter((c) => state.hotNumbers.includes(cellNumber(c)));
  // A field where a dart found somebody's own ship (friendly fire off) is a sure hit for everybody else.
  const exposed = (state.exposed ?? []).filter((c) => pool.includes(c));
  if (exposed.length > 0 && random() < HUNT_CHANCE[level]) {
    const cell = exposed[Math.floor(random() * exposed.length)];
    return { base: cellNumber(cell), multiplier: cellMultiplier(cell) };
  }
  const from = lead.length > 0 && random() < HUNT_CHANCE[level] ? lead : hot.length > 0 && random() < HUNT_CHANCE[level] ? hot : pool;
  const cell = from[Math.floor(random() * from.length)];
  return { base: cellNumber(cell), multiplier: cellMultiplier(cell) };
}

/** What the bot whose turn it is aims its next dart at. */
export function partyBotAim(state: PartyState, level: BotLevel, random: () => number = Math.random): PartyAim {
  const player = state.players[state.current];
  switch (state.mode) {
    case "clock": {
      const target = CLOCK_TARGETS[Math.min(player.progress, CLOCK_TARGETS.length - 1)];
      return target === 25 ? { base: 25, multiplier: 2 } : { base: target, multiplier: 1 };
    }
    case "shanghai": {
      const number = state.round + 1;
      const done = player.turnDarts.filter((d) => d.number === number).map((d) => d.multiplier);
      const missing = ([3, 1, 2] as const).filter((m) => !done.includes(m));
      return { base: number, multiplier: missing[0] ?? 3 };
    }
    case "halveIt":
    case "bermuda": {
      const targets = roundTargetsFor(state.mode);
      const target = targets[Math.min(state.round, targets.length - 1)];
      if (target.kind === "number") return { base: target.value, multiplier: 3 };
      if (target.kind === "double") return { base: 20, multiplier: 2 };
      if (target.kind === "triple") return { base: 20, multiplier: 3 };
      return { base: 25, multiplier: 2 };
    }
    case "gotcha": {
      const { base, multiplier } = x01AimFor(state.options.gotchaTarget - player.score, state.options.gotchaOut);
      return { base, multiplier };
    }
    case "battleship":
      return battleshipAim(state, level, random);
    case "minigolf": {
      // The next field of the hole, the cup last.
      const field = state.course[state.hole].fields[player.ballAt];
      return { base: cellNumber(field), multiplier: cellMultiplier(field) };
    }
    case "vault": {
      // Halves the range the secret number can still be in, like a person cracking a safe would.
      const guess = Math.min(20, Math.max(1, Math.floor((player.lo + player.hi) / 2)));
      return { base: guess, multiplier: 1 };
    }
    default: {
      // Killer: first the own number, then the number of the weakest other player still in.
      const zone = state.options.killerZone === "double" ? 2 : 1;
      if (!player.isKiller) return { base: player.number, multiplier: zone };
      const others = state.players.filter((p) => p !== player && !p.out);
      const fewest = Math.min(...others.map((p) => p.lives));
      const weakest = others.filter((p) => p.lives === fewest);
      const victim = weakest[Math.floor(random() * weakest.length)] ?? player;
      return { base: victim.number, multiplier: zone };
    }
  }
}

/** One thrown dart of a bot, as the score pad would report it (a miss is 0). */
export function throwPartyBotDart(state: PartyState, level: BotLevel, random: () => number = Math.random): { baseValue: number; multiplier: number } {
  const aim = partyBotAim(state, level, random);
  const dart = throwAimedDart(aim.base, aim.multiplier, partyBotSpread(level), random);
  return { baseValue: dart.baseValue, multiplier: dart.multiplier };
}
