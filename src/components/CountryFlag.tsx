import type { CSSProperties, ReactNode } from "react";

/**
 * Small country flag for player identity rows. Self-contained inline SVG so
 * flags render consistently on Windows, where emoji flags do not exist.
 * Falls back to a neutral globe badge for any country we have no artwork for.
 */

function starPoints(cx: number, cy: number, radius: number): string {
  const points: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? radius : radius * 0.42;
    points.push(`${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`);
  }
  return points.join(" ");
}

function UnionJack() {
  return (
    <>
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#fff" strokeWidth="4" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#c8102e" strokeWidth="2" />
      <path d="M12 0 V16 M0 8 H24" stroke="#fff" strokeWidth="5.4" />
      <path d="M12 0 V16 M0 8 H24" stroke="#c8102e" strokeWidth="3" />
    </>
  );
}

function FlagArt({ country }: { country: string }) {
  const key = country.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");

  switch (key) {
    case "india":
      return (
        <>
          <rect width="24" height="16" fill="#fff" />
          <rect width="24" height="5.34" fill="#ff9933" />
          <rect y="10.66" width="24" height="5.34" fill="#138808" />
          <circle cx="12" cy="8" r="2.15" fill="none" stroke="#000080" strokeWidth="0.45" />
          <circle cx="12" cy="8" r="0.38" fill="#000080" />
          <g stroke="#000080" strokeWidth="0.22">
            <path d="M12 5.85V10.15M9.85 8H14.15M10.48 6.48L13.52 9.52M13.52 6.48L10.48 9.52" />
          </g>
        </>
      );

    case "australia":
      return (
        <>
          <rect width="24" height="16" fill="#00247d" />
          <svg width="12" height="8" viewBox="0 0 24 16" preserveAspectRatio="none">
            <UnionJack />
          </svg>
          <g fill="#fff">
            <polygon points={starPoints(6, 12, 1.7)} />
            <polygon points={starPoints(17.2, 12.2, 1.35)} />
            <polygon points={starPoints(20.6, 8.4, 0.9)} />
            <polygon points={starPoints(16.8, 5.9, 0.95)} />
            <polygon points={starPoints(21, 3.6, 0.85)} />
            <polygon points={starPoints(18.3, 1.7, 0.8)} />
          </g>
        </>
      );

    case "england":
      return (
        <>
          <rect width="24" height="16" fill="#fff" />
          <path d="M10 0H14V16H10ZM0 6H24V10H0Z" fill="#c8102e" />
        </>
      );

    case "newzealand":
      return (
        <>
          <rect width="24" height="16" fill="#012169" />
          <svg width="12" height="8" viewBox="0 0 24 16" preserveAspectRatio="none">
            <UnionJack />
          </svg>
          <g>
            <polygon points={starPoints(20.4, 4, 1.2)} fill="#fff" />
            <polygon points={starPoints(20.4, 4, 0.8)} fill="#c8102e" />
            <polygon points={starPoints(17.4, 7.2, 1.15)} fill="#fff" />
            <polygon points={starPoints(17.4, 7.2, 0.76)} fill="#c8102e" />
            <polygon points={starPoints(21, 10.2, 1.2)} fill="#fff" />
            <polygon points={starPoints(21, 10.2, 0.8)} fill="#c8102e" />
            <polygon points={starPoints(18.4, 13.2, 1.05)} fill="#fff" />
            <polygon points={starPoints(18.4, 13.2, 0.68)} fill="#c8102e" />
          </g>
        </>
      );

    case "southafrica":
      return (
        <>
          <rect width="24" height="16" fill="#de3831" />
          <rect y="8" width="24" height="8" fill="#002395" />
          <path d="M0 0L11 8L0 16H4.5L13.2 9.2H24V6.8H13.2L4.5 0Z" fill="#fff" />
          <path d="M0 1.25L9.1 8L0 14.75H2.5L10.3 8.6H24V7.4H10.3L2.5 1.25Z" fill="#007a4d" />
          <path d="M0 3.1L6.8 8L0 12.9Z" fill="#000" />
          <path d="M0 4.45L5 8L0 11.55Z" fill="#ffb612" />
        </>
      );

    case "westindies":
      return (
        <>
          <rect width="24" height="16" fill="#7a0c2e" />
          <circle cx="12" cy="9.2" r="4.8" fill="#f6c445" opacity="0.92" />
          <path d="M5 13.4C8.2 7.8 15.8 7.8 19 13.4" fill="none" stroke="#7a0c2e" strokeWidth="1.1" />
          <g stroke="#7a0c2e" strokeWidth="0.8" strokeLinecap="round">
            <path d="M9.6 12.8V6.1M12 12.8V5.5M14.4 12.8V6.1" />
            <path d="M9.1 5.4H14.9" />
          </g>
        </>
      );

    case "srilanka":
      return (
        <>
          <rect width="24" height="16" fill="#8d153a" />
          <rect x="0.6" y="0.6" width="22.8" height="14.8" fill="none" stroke="#ffb700" strokeWidth="1.1" />
          <rect x="1.6" y="1.6" width="6" height="12.8" fill="#ffb700" />
          <rect x="2.3" y="2.3" width="4.6" height="11.4" fill="#8d153a" />
          <path
            d="M12.2 6.2c.9-.5 1.7-.2 1.9.5l.7 2.1 1.4 1.1c.5.4.4 1-.2 1.2l-2 .7-1.9 2c-.5.5-1.2.2-1.2-.4V9.1c0-.4.1-.7.4-1l.9-1.9Z"
            fill="#ffb700"
          />
          <path d="M20.3 3.1c.7.5.7 1.2 0 1.8-.7-.6-.7-1.3 0-1.8ZM20.3 11.2c.7.5.7 1.2 0 1.8-.7-.6-.7-1.3 0-1.8Z" fill="#ffb700" />
        </>
      );

    case "afghanistan":
      return (
        <>
          <rect width="8" height="16" fill="#000" />
          <rect x="8" width="8" height="16" fill="#d32011" />
          <rect x="16" width="8" height="16" fill="#007a36" />
          <circle cx="12" cy="8" r="2" fill="none" stroke="#fff" strokeWidth="0.5" />
          <path d="M12 6.2V9.8M10.4 7.2H13.6M10.8 9.3H13.2" stroke="#fff" strokeWidth="0.45" strokeLinecap="round" />
        </>
      );

    case "usa":
    case "unitedstates":
    case "unitedstatesofamerica":
      return (
        <>
          <rect width="24" height="16" fill="#fff" />
          <g fill="#b22234">
            <path d="M0 0H24V1.23H0ZM0 2.46H24V3.69H0ZM0 4.92H24V6.15H0ZM0 7.38H24V8.61H0ZM0 9.85H24V11.08H0ZM0 12.31H24V13.54H0ZM0 14.77H24V16H0Z" />
          </g>
          <rect width="10.2" height="8.61" fill="#3c3b6e" />
          <g fill="#fff">
            <circle cx="2" cy="1.7" r="0.42" />
            <circle cx="5" cy="1.7" r="0.42" />
            <circle cx="8" cy="1.7" r="0.42" />
            <circle cx="3.5" cy="3.2" r="0.42" />
            <circle cx="6.5" cy="3.2" r="0.42" />
            <circle cx="2" cy="4.7" r="0.42" />
            <circle cx="5" cy="4.7" r="0.42" />
            <circle cx="8" cy="4.7" r="0.42" />
            <circle cx="3.5" cy="6.2" r="0.42" />
            <circle cx="6.5" cy="6.2" r="0.42" />
            <circle cx="2" cy="7.7" r="0.42" />
            <circle cx="5" cy="7.7" r="0.42" />
            <circle cx="8" cy="7.7" r="0.42" />
          </g>
        </>
      );

    case "zimbabwe":
      return (
        <>
          <rect width="24" height="16" fill="#fff" />
          <path d="M0 0H24V2.7H0ZM0 5.3H24V8H0ZM0 10.7H24V13.3H0Z" fill="#009739" />
          <path d="M0 2.7H24V5.3H0ZM0 8H24V10.7H0Z" fill="#fce300" />
          <path d="M0 13.3H24V16H0Z" fill="#ef3340" />
          <path d="M0 0L9.2 8L0 16Z" fill="#fff" />
          <path d="M0 1.55L7.6 8L0 14.45Z" fill="#000" />
          <polygon points={starPoints(3.6, 8, 1.65)} fill="#ef3340" />
        </>
      );

    case "trinidadandtobago":
      return (
        <>
          <rect width="24" height="16" fill="#da1a35" />
          <path d="M0 0H24V3.2L4.2 16H0Z" fill="#fff" />
          <path d="M0 0H24V1.6L1.8 16H0Z" fill="#000" />
        </>
      );

    case "bangladesh":
      return (
        <>
          <rect width="24" height="16" fill="#006a4e" />
          <circle cx="10.6" cy="8" r="4.2" fill="#f42a41" />
        </>
      );

    case "ireland":
      return (
        <>
          <rect width="8" height="16" fill="#169b62" />
          <rect x="8" width="8" height="16" fill="#fff" />
          <rect x="16" width="8" height="16" fill="#ff883e" />
        </>
      );

    case "scotland":
      return (
        <>
          <rect width="24" height="16" fill="#0065bd" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#fff" strokeWidth="3.2" />
        </>
      );

    case "netherlands":
      return (
        <>
          <rect width="24" height="5.34" fill="#ae1c28" />
          <rect y="5.34" width="24" height="5.33" fill="#fff" />
          <rect y="10.67" width="24" height="5.33" fill="#21468b" />
        </>
      );

    case "namibia":
      return (
        <>
          <rect width="24" height="16" fill="#003580" />
          <path d="M24 0V16H0Z" fill="#009543" />
          <path d="M0 0L24 16" stroke="#fff" strokeWidth="4.4" />
          <path d="M0 0L24 16" stroke="#d21034" strokeWidth="2.2" />
          <circle cx="5.2" cy="4.4" r="2.1" fill="#ffce00" />
          <g stroke="#d21034" strokeWidth="0.35">
            <path d="M5.2 2.4V6.4M3.2 4.4H7.2M3.8 3L6.6 5.8M6.6 3L3.8 5.8" />
          </g>
        </>
      );

    case "nepal":
      return (
        <>
          <rect width="24" height="16" fill="#fff" />
          <path d="M1.2 0.8L12.8 0.8L6.7 5.4H12L4.2 12.4H12L1.2 15.2Z" fill="#dc143c" stroke="#003893" strokeWidth="1.4" />
          <path d="M4.4 4.1L7.3 3.6L5.8 5.2Z" fill="#fff" />
          <circle cx="4.9" cy="8.8" r="1.1" fill="#fff" />
        </>
      );

    case "uae":
    case "unitedarabemirates":
      return (
        <>
          <rect width="24" height="16" fill="#fff" />
          <rect width="24" height="5.34" fill="#00732f" />
          <rect y="10.67" width="24" height="5.33" fill="#000" />
          <rect width="6" height="16" fill="#ff0000" />
        </>
      );

    case "pakistan":
      return (
        <>
          <rect width="24" height="16" fill="#01411c" />
          <rect width="5" height="16" fill="#fff" />
          <circle cx="14.4" cy="7.6" r="3.5" fill="#fff" />
          <circle cx="15.5" cy="7.1" r="3.2" fill="#01411c" />
          <polygon points={starPoints(17.4, 4.3, 1)} fill="#fff" />
        </>
      );

    default:
      return (
        <>
          <rect width="24" height="16" fill="#0d1728" />
          <circle cx="12" cy="8" r="4.1" fill="none" stroke="#9fb4d8" strokeWidth="0.9" />
          <path d="M12 3.9V12.1M7.9 8H16.1M9 5.2C11.8 7 11.8 9 9 10.8M15 5.2C12.2 7 12.2 9 15 10.8" fill="none" stroke="#9fb4d8" strokeWidth="0.7" />
        </>
      );
  }
}

export function CountryFlag({
  country,
  size = 18,
  className = "",
  label,
  style,
}: {
  country: string;
  /** width in pixels; height follows at a 3:2 ratio */
  size?: number;
  className?: string;
  /** accessible name; omit when the country name is already next to the flag */
  label?: string;
  style?: CSSProperties;
}): ReactNode {
  return (
    <span
      className={className}
      title={label ?? country}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        display: "inline-flex",
        width: size,
        height: Math.round(size * 0.667),
        flex: "0 0 auto",
        overflow: "hidden",
        borderRadius: Math.max(2, Math.round(size * 0.12)),
        boxShadow: "0 0 0 1px rgba(255,255,255,.2), 0 1px 3px rgba(0,0,0,.35)",
        verticalAlign: "-0.08em",
        ...style,
      }}>
      <svg viewBox="0 0 24 16" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <FlagArt country={country} />
      </svg>
    </span>
  );
}
