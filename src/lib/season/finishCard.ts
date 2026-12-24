import type { TeamId } from "@/data/teams";
import { seasonTeam } from "./catalog";
import { computeTable, seasonAwards, seasonRecap } from "./season";
import type { SeasonState } from "./types";

function teamName(id: TeamId): string {
  return seasonTeam(id)?.name ?? id;
}

function teamColor(id: TeamId): string {
  return seasonTeam(id)?.c1 ?? "#f6cc1b";
}

/** Render a 1080×1350 season finish card and return a PNG data URL. */
export function renderSeasonFinishCard(state: SeasonState): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const team = seasonTeam(state.userTeam);
  const table = computeTable(state);
  const row = table.find((r) => r.teamId === state.userTeam);
  const awards = seasonAwards(state);
  const recap = seasonRecap(state);
  const champion = state.champion ? teamName(state.champion) : "IPL 2027";

  ctx.fillStyle = "#070b16";
  ctx.fillRect(0, 0, 1080, 1350);
  const glow = ctx.createRadialGradient(180, 80, 20, 180, 80, 520);
  glow.addColorStop(0, `${teamColor(state.userTeam)}99`);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1350);

  ctx.fillStyle = "#f6cc1b";
  ctx.font = "700 28px Oswald, sans-serif";
  ctx.fillText("MANAGER MODE IPL · 2027", 72, 96);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 64px Oswald, sans-serif";
  ctx.fillText(team?.name ?? state.userTeam, 72, 176);

  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = "500 28px Barlow, sans-serif";
  const finish =
    state.champion === state.userTeam
      ? "Champions of IPL 2027"
      : state.runnerUp === state.userTeam
        ? "Runners-up"
        : row
          ? `Finished ${row.position} · ${row.points} pts`
          : "Season complete";
  ctx.fillText(finish, 72, 224);
  ctx.fillText(`${champion} · ${row ? `${row.won}W ${row.lost}L` : ""}`, 72, 264);

  const tiles = [
    ["Position", row ? String(row.position) : "—"],
    ["Points", row ? String(row.points) : "—"],
    ["NRR", row ? `${row.nrr >= 0 ? "+" : ""}${row.nrr.toFixed(3)}` : "—"],
  ];
  tiles.forEach((tile, i) => {
    const x = 72 + i * 312;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(x, 310, 288, 120);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "600 22px Barlow Condensed, sans-serif";
    ctx.fillText(tile[0].toUpperCase(), x + 20, 352);
    ctx.fillStyle = "#ffe08a";
    ctx.font = "700 48px Oswald, sans-serif";
    ctx.fillText(tile[1], x + 20, 404);
  });

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 30px Oswald, sans-serif";
  ctx.fillText("KEY WINS", 72, 500);
  ctx.font = "500 24px Barlow, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  const wins = recap.keyWins.slice(0, 4);
  if (wins.length === 0) {
    ctx.fillText("No wins recorded.", 72, 544);
  } else {
    wins.forEach((win, i) => {
      ctx.fillText(
        `${win.label}: ${teamName(win.opponent)} · ${win.marginText}`,
        72,
        544 + i * 36
      );
    });
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 30px Oswald, sans-serif";
  ctx.fillText("ORANGE / PURPLE", 72, 730);
  ctx.font = "500 24px Barlow, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(
    awards.orangeCap
      ? `Orange Cap · ${awards.orangeCap.name} · ${awards.orangeCap.value} runs`
      : "Orange Cap · —",
    72,
    774
  );
  ctx.fillText(
    awards.purpleCap
      ? `Purple Cap · ${awards.purpleCap.name} · ${awards.purpleCap.value} wkts`
      : "Purple Cap · —",
    72,
    810
  );
  if (recap.userTopScorer) {
    ctx.fillText(
      `Your leading scorer · ${recap.userTopScorer.name} · ${recap.userTopScorer.value}`,
      72,
      846
    );
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 30px Oswald, sans-serif";
  ctx.fillText("TREATMENT ROOM", 72, 920);
  ctx.font = "500 24px Barlow, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  if (recap.injuries.length === 0) {
    ctx.fillText("No current injuries.", 72, 964);
  } else {
    recap.injuries.slice(0, 4).forEach((inj, i) => {
      ctx.fillText(
        `${inj.playerName} · ${inj.description}`,
        72,
        964 + i * 34
      );
    });
  }

  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = "500 20px Barlow, sans-serif";
  ctx.fillText("Unofficial fan game · scores generated in Manager Mode IPL", 72, 1288);

  return canvas.toDataURL("image/png");
}

export function downloadSeasonFinishCard(state: SeasonState): void {
  const url = renderSeasonFinishCard(state);
  if (!url) return;
  const a = document.createElement("a");
  a.href = url;
  a.download = `${state.userTeam}-ipl-2027-season.png`;
  a.click();
}

export async function shareSeasonFinishCard(state: SeasonState): Promise<void> {
  const url = renderSeasonFinishCard(state);
  if (!url) return;
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], `${state.userTeam}-ipl-2027-season.png`, {
    type: "image/png",
  });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      title: "IPL 2027 season",
      text: `${teamName(state.userTeam)} season recap`,
      files: [file],
    });
    return;
  }
  downloadSeasonFinishCard(state);
}
