"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { copyToClipboard } from "@/lib/share";
import { auctionShareText, drawAuctionCard, type AuctionCardData } from "@/lib/auctionGame/card";

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function AuctionShareCard({
  data,
  fileName,
}: {
  data: AuctionCardData;
  fileName: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const draw = () => {
      if (!cancelled) drawAuctionCard(canvas, data);
    };
    draw();
    // Canvas needs the web fonts loaded to measure Oswald/Barlow correctly.
    document.fonts?.ready.then(draw).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [data]);

  const getBlob = useCallback(
    () =>
      new Promise<Blob | null>((resolve) => {
        const canvas = canvasRef.current;
        if (!canvas) {
          resolve(null);
          return;
        }
        canvas.toBlob(resolve, "image/png");
      }),
    []
  );

  const download = useCallback(async () => {
    const blob = await getBlob();
    if (blob) downloadBlob(blob, fileName);
  }, [fileName, getBlob]);

  const share = useCallback(async () => {
    const blob = await getBlob();
    const text = auctionShareText(data);
    if (blob && typeof navigator.share === "function") {
      const file = new File([blob], fileName, { type: "image/png" });
      try {
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: `${data.teamShort} auction results`, text });
          return;
        }
        await navigator.share({ title: `${data.teamShort} auction results`, text });
        return;
      } catch {
        // user cancelled or share failed — fall through to copy
      }
    }
    copyToClipboard(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2_200);
  }, [data, fileName, getBlob]);

  const copy = useCallback(() => {
    copyToClipboard(auctionShareText(data));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2_200);
  }, [data]);

  return (
    <section className="plate p-3" aria-label="Shareable auction results card">
      <div className="flex items-center justify-between gap-2">
        <span className="plate-head text-xs text-white/60">Share card</span>
        <span className="text-[10px] uppercase tracking-widest text-white/30" style={{ fontFamily: "var(--font-cond)" }}>
          1080 × 1350 PNG
        </span>
      </div>

      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Shareable auction results card for ${data.teamName}`}
        className="mt-2 w-full rounded-xl border border-white/10 shadow-2xl"
      />

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={download}
          className="rounded-lg px-2 py-2.5 text-[10px] font-bold uppercase leading-tight tracking-widest"
          style={{ fontFamily: "var(--font-cond)", background: "#f6cc1b", color: "#0b2a55" }}>
          Download PNG
        </button>
        <button
          type="button"
          onClick={share}
          className="rounded-lg border border-white/15 px-2 py-2.5 text-[10px] font-bold uppercase leading-tight tracking-widest text-white/65 hover:bg-white/5"
          style={{ fontFamily: "var(--font-cond)" }}>
          Share
        </button>
        <button
          type="button"
          onClick={copy}
          className="rounded-lg border border-white/15 px-2 py-2.5 text-[10px] font-bold uppercase leading-tight tracking-widest text-white/65 hover:bg-white/5"
          style={{ fontFamily: "var(--font-cond)" }}>
          {copied ? "Copied ✓" : "Copy text"}
        </button>
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-white/30">
        The card is generated in this browser and contains no server data. Share opens the device share sheet when
        available.
      </p>
    </section>
  );
}
