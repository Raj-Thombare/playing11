import type { BowlStyle, Player, Role } from "@/data/teams";
import { ROLE_LABEL } from "@/lib/xi";

const BOWL_LABEL: Record<BowlStyle, string> = {
  fast: "Fast bowler",
  "fast-medium": "Fast-medium",
  "medium-fast": "Medium-fast",
  medium: "Medium",
  "left-arm-fast": "Left-arm fast",
  "left-arm-medium-fast": "Left-arm medium-fast",
  "left-arm-medium": "Left-arm seamer",
  "off-spin": "Off-spinner",
  "leg-spin": "Leg-spinner",
  "left-arm-spin": "Left-arm spinner",
  chinaman: "Chinaman",
};

export function batHandLabel(hand: Player["batHand"]): string | null {
  if (hand === "L") return "Left-hand bat";
  if (hand === "R") return "Right-hand bat";
  return null;
}

export function bowlStyleLabel(style: BowlStyle | undefined): string | null {
  return style ? BOWL_LABEL[style] : null;
}

/** Role plus the batting hand or bowling type the user needs to tell players apart. */
export function playerTypeLabel(
  player: Pick<Player, "role" | "batHand" | "bowlStyle">
): string {
  const role = ROLE_LABEL[player.role];
  const hand = batHandLabel(player.batHand);
  const bowl = bowlStyleLabel(player.bowlStyle);
  if (player.role === "BAT" || player.role === "WK") {
    return hand ? `${role} · ${hand}` : role;
  }
  if (player.role === "AR") {
    return bowl ? `${role} · ${bowl}` : role;
  }
  return bowl ?? role;
}

export function engineBowlStyle(
  style: BowlStyle | undefined
): "pace" | "off-spin" | "left-arm-spin" | "leg-spin" | "wrist-spin" | null {
  if (!style) return null;
  if (style === "off-spin" || style === "left-arm-spin" || style === "leg-spin") {
    return style;
  }
  if (style === "chinaman") return "wrist-spin";
  return "pace";
}

export function isBatterRole(role: Role): boolean {
  return role === "BAT" || role === "WK";
}
