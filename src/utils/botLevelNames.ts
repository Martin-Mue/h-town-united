import type { BotLevel } from "@/types/game";

export const BOT_LEVELS: BotLevel[] = ["easy", "medium", "hard", "elite", "legendary"];
/** Translation keys of the bot names, the same as in the X01 and Cricket games. */
export const BOT_NAME_KEYS: Record<BotLevel, string> = { easy: "game.botLv1", medium: "game.botLv2", hard: "game.botLv3", elite: "game.botLv4", legendary: "game.botLv5" };
