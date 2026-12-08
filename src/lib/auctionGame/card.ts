import { fmtLakhs } from "./engine";

/** Data needed to draw the downloadable auction card. All money is lakhs. */
export interface AuctionCardData {
  teamName: string;
  teamShort: string;
  city: string;
  c1: string;
  c2: string;
  ink: string;
  purse: number;
  spent: number;
  squadSize: number;
  overseas: number;
  /** Total auction buys, including any beyond the five shown on the card. */
  buyCount: number;
  buys: { name: string; role: string; price: number; overseas: boolean }[];
  badges: string[];
  auctionDate: string;
}

const W = 1080;
const H = 1350;
const DISPLAY = '"Oswald", "Arial Narrow", sans-serif';
const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function font(ctx: CanvasRenderingContext2D, size: number, family: string, weight = 700): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function pill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  fill: string,
  color: string,
  border?: string
): number {
  font(ctx, 25, COND, 700);
  const padX = 18;
  const w = ctx.measureText(text.toUpperCase()).width + padX * 2;
  const h = 42;
  roundRect(ctx, x, y, w, h, 21);
  ctx.fillStyle = fill;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), x + padX, y + h / 2 + 1);
  return w;
}

/** Draw the 1080×1350 results card. Safe to call repeatedly. */
export function drawAuctionCard(canvas: HTMLCanvasElement, data: AuctionCardData): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // base
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0c1424");
  bg.addColorStop(0.55, "#080b13");
  bg.addColorStop(1, "#0d1119");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // team colour band
  const band = ctx.createLinearGradient(0, 0, W, 480);
  band.addColorStop(0, data.c1);
  band.addColorStop(0.62, data.c2);
  band.addColorStop(1, "#0b0f18");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, 480);

  // diagonal texture
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = data.ink;
  for (let i = -2; i < 8; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * 210, 0);
    ctx.lineTo(i * 210 + 90, 0);
    ctx.lineTo(i * 210 - 240, 480);
    ctx.lineTo(i * 210 - 330, 480);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // header
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  font(ctx, 30, COND, 700);
  ctx.fillStyle = data.ink;
  ctx.globalAlpha = 0.75;
  ctx.fillText("TATA IPL 2027 · AUCTION ROOM", 72, 92);
  ctx.globalAlpha = 1;

  font(ctx, 108, DISPLAY, 700);
  ctx.fillStyle = data.ink;
  ctx.fillText("AUCTION", 66, 210);
  ctx.fillText("RESULTS", 66, 306);

  // team badge
  roundRect(ctx, 766, 78, 244, 244, 48);
  ctx.fillStyle = "rgba(0,0,0,.28)";
  ctx.fill();
  ctx.strokeStyle = data.ink;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  font(ctx, 104, DISPLAY, 700);
  ctx.fillStyle = data.ink;
  ctx.fillText(data.teamShort, 888, 228);

  // team name + city
  ctx.textAlign = "left";
  font(ctx, 58, DISPLAY, 700);
  const teamName = fitText(ctx, data.teamName.toUpperCase(), 680);
  ctx.fillStyle = data.ink;
  ctx.fillText(teamName, 72, 404);
  font(ctx, 28, COND, 600);
  ctx.globalAlpha = 0.7;
  ctx.fillText(
    `${data.city.toUpperCase()} · ${data.auctionDate.toUpperCase()}`,
    74,
    444
  );
  ctx.globalAlpha = 1;

  // stat cards
  const cards = [
    { label: "PURSE LEFT", value: fmtLakhs(data.purse), tone: "#8fd694" },
    { label: "FINAL SQUAD", value: `${data.squadSize}/25`, tone: "#f6cc1b" },
    { label: "OVERSEAS", value: `${data.overseas}/8`, tone: "#9cc3ff" },
  ];
  const cardW = 300;
  cards.forEach((c, i) => {
    const x = 72 + i * (cardW + 18);
    roundRect(ctx, x, 508, cardW, 146, 24);
    ctx.fillStyle = "rgba(255,255,255,.045)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.1)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    font(ctx, 23, COND, 700);
    ctx.fillStyle = "rgba(255,255,255,.42)";
    ctx.textAlign = "left";
    ctx.fillText(c.label, x + 26, 552);
    font(ctx, 54, DISPLAY, 700);
    ctx.fillStyle = c.tone;
    ctx.fillText(c.value, x + 24, 620);
  });

  // top buys
  const panelY = 700;
  roundRect(ctx, 72, panelY, 936, 388, 28);
  ctx.fillStyle = "rgba(255,255,255,.035)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.09)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  font(ctx, 26, COND, 700);
  ctx.fillStyle = "rgba(255,255,255,.45)";
  ctx.fillText("TOP BUYS", 102, panelY + 50);
  font(ctx, 24, COND, 600);
  ctx.fillStyle = "rgba(255,255,255,.3)";
  ctx.textAlign = "right";
  ctx.fillText(`${data.buyCount} AUCTION BUY${data.buyCount === 1 ? "" : "S"}`, 978, panelY + 50);
  ctx.textAlign = "left";

  if (data.buys.length === 0) {
    font(ctx, 30, COND, 600);
    ctx.fillStyle = "rgba(255,255,255,.45)";
    ctx.fillText("No auction buys — retained squad only.", 104, panelY + 130);
  } else {
    data.buys.slice(0, 4).forEach((buy, i) => {
      const y = panelY + 102 + i * 68;
      if (i > 0) {
        ctx.strokeStyle = "rgba(255,255,255,.06)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(102, y - 38);
        ctx.lineTo(978, y - 38);
        ctx.stroke();
      }
      font(ctx, 26, DISPLAY, 600);
      ctx.fillStyle = "rgba(255,255,255,.28)";
      ctx.fillText(String(i + 1).padStart(2, "0"), 104, y);
      font(ctx, 34, DISPLAY, 600);
      ctx.fillStyle = "rgba(255,255,255,.88)";
      ctx.fillText(fitText(ctx, buy.name, 560), 166, y);
      font(ctx, 22, COND, 700);
      ctx.fillStyle = "rgba(255,255,255,.38)";
      ctx.fillText(`${buy.role.toUpperCase()}${buy.overseas ? "  ✈" : ""}`, 166, y + 28);
      font(ctx, 36, DISPLAY, 700);
      ctx.fillStyle = "#ffc75a";
      ctx.textAlign = "right";
      ctx.fillText(fmtLakhs(buy.price), 978, y + 8);
      ctx.textAlign = "left";
    });
  }

  // badges
  ctx.textAlign = "left";
  font(ctx, 26, COND, 700);
  ctx.fillStyle = "rgba(255,255,255,.45)";
  ctx.fillText("BADGES EARNED", 72, 1150);

  let bx = 72;
  let by = 1178;
  if (data.badges.length === 0) {
    font(ctx, 27, COND, 600);
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.fillText("No badges this time — the squad is on the board.", 74, 1190);
  } else {
    for (const badge of data.badges.slice(0, 5)) {
      font(ctx, 25, COND, 700);
      const width = ctx.measureText(badge.toUpperCase()).width + 40;
      if (bx + width > 1010) {
        bx = 72;
        by += 54;
      }
      const used = pill(ctx, bx, by, badge, "rgba(246,204,27,.12)", "#ffe08a", "rgba(246,204,27,.4)");
      bx += used + 12;
    }
  }

  // footer
  ctx.strokeStyle = "rgba(255,255,255,.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 1268);
  ctx.lineTo(1008, 1268);
  ctx.stroke();
  font(ctx, 24, COND, 700);
  ctx.fillStyle = "rgba(255,255,255,.4)";
  ctx.fillText("IPL XI BUILDER · UNOFFICIAL FAN GAME", 72, 1310);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,.28)";
  ctx.fillText("BUILD YOUR PLAYING XI", 1008, 1310);
  ctx.textAlign = "left";

  // spent ribbon
  font(ctx, 22, COND, 600);
  ctx.fillStyle = "rgba(255,255,255,.28)";
  ctx.textAlign = "center";
  ctx.fillText(`TOTAL SPENT ${fmtLakhs(data.spent)}`, W / 2, 675);
  ctx.textAlign = "left";
}

export function auctionShareText(data: AuctionCardData): string {
  const lines = [
    `🏏 ${data.teamName} — IPL 2027 Auction results`,
    `Purse left ${fmtLakhs(data.purse)} · Squad ${data.squadSize}/25 · Overseas ${data.overseas}/8`,
  ];
  if (data.buys.length) {
    lines.push("", `Top buys (${data.buyCount} auction buy${data.buyCount === 1 ? "" : "s"}):`);
    data.buys.slice(0, 5).forEach((buy, i) => {
      lines.push(`${i + 1}. ${buy.name} — ${fmtLakhs(buy.price)}${buy.overseas ? " ✈" : ""}`);
    });
  }
  if (data.badges.length) {
    lines.push("", `Badges: ${data.badges.join(" · ")}`);
  } else {
    lines.push("", "Badges: none this time");
  }
  lines.push("", `Auction room · ${data.auctionDate}`, "IPL XI Builder — unofficial fan game");
  return lines.join("\n");
}
