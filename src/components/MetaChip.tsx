import type { ReactNode } from "react";

/* Small season / auction context pill used under the shared app bar. */
export function MetaChip({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "accent";
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tracking-wide ${
        tone === "accent" ? "text-white/80" : "text-white/70"
      }`}
      style={{
        fontFamily: "var(--font-cond)",
        borderColor:
          tone === "accent" ? "rgba(246,204,27,.35)" : "rgba(255,255,255,.1)",
        background:
          tone === "accent" ? "rgba(246,204,27,.04)" : "rgba(255,255,255,.03)",
      }}>
      {children}
    </span>
  );
}
