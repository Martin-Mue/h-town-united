import { Camera, Keyboard, Radio } from "lucide-react";
import type { InputMethod } from "@/lib/onlineRooms";

/** The icon that stands for an input method next to a player's name. */
export const INPUT_ICONS: Record<InputMethod, typeof Camera> = { manual: Keyboard, camera: Camera, autodarts: Radio };
