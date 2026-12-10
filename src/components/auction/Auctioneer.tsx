"use client";

/**
 * Broadcast-style auctioneer. The figure is deliberately kept in silhouette,
 * under a warm stage key light, so the gavel and podium carry the scene rather
 * than a drawn face. `swingKey` remounts the gavel on every bid / hammer call
 * so the 0.55s swing replays without any timers of its own.
 */
export function Auctioneer({
  callText,
  swingKey,
  status,
}: {
  callText: string;
  swingKey: string;
  status: "live" | "sold" | "unsold";
}) {
  return (
    <div className="ar-auctioneer-row">
      <div className="ar-auctioneer">
        <svg
          viewBox="0 0 240 270"
          role="img"
          aria-label="Auctioneer in silhouette at a spotlit IPL 2027 podium, raising a brass gavel"
          focusable="false">
          <title>Auctioneer at the IPL 2027 podium</title>
          <defs>
            <radialGradient id="ar-ae-halo" cx="50%" cy="42%" r="52%">
              <stop offset="0%" stopColor="#ffc72c" stopOpacity="0.24" />
              <stop offset="62%" stopColor="#d99a18" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#ffc72c" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ar-ae-figure" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#202c49" />
              <stop offset="52%" stopColor="#111a2c" />
              <stop offset="100%" stopColor="#050a14" />
            </linearGradient>
            <linearGradient id="ar-ae-rim" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#ffc72c" stopOpacity="0" />
              <stop offset="55%" stopColor="#ffdf8a" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#fff4c7" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ar-ae-podium" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1c2a48" />
              <stop offset="46%" stopColor="#0c1528" />
              <stop offset="100%" stopColor="#040812" />
            </linearGradient>
            <linearGradient id="ar-ae-wood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#60401d" />
              <stop offset="36%" stopColor="#b8843a" />
              <stop offset="64%" stopColor="#5a3814" />
              <stop offset="100%" stopColor="#2a1808" />
            </linearGradient>
            <linearGradient id="ar-ae-brass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#5d3d0e" />
              <stop offset="34%" stopColor="#f2d17b" />
              <stop offset="58%" stopColor="#c28d25" />
              <stop offset="100%" stopColor="#6d4a10" />
            </linearGradient>
            <linearGradient id="ar-ae-gold" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8a5a10" />
              <stop offset="46%" stopColor="#ffe27a" />
              <stop offset="100%" stopColor="#b47d13" />
            </linearGradient>
          </defs>

          <ellipse cx="120" cy="124" rx="108" ry="106" fill="url(#ar-ae-halo)" />
          <ellipse cx="120" cy="260" rx="78" ry="7" fill="#000" opacity="0.55" />

          {/* auctioneer kept in shadow: head, shoulders, shirt and tie only */}
          <g opacity="0.94">
            <path
              d="M69 178 C69 145 88 126 106 119 L134 119 C152 126 171 145 171 178 Z"
              fill="url(#ar-ae-figure)"
            />
            <circle cx="120" cy="91" r="26" fill="url(#ar-ae-figure)" />
            <path d="M107 114 H133 V128 H107 Z" fill="#0b1220" />
            <path d="M109 120 L120 129 L114 148 L105 132 Z" fill="#0a111e" opacity="0.9" />
            <path d="M131 120 L120 129 L126 148 L135 132 Z" fill="#0a111e" opacity="0.9" />
            <path d="M118.5 126 H121.5 L124 160 L120 168 L116 160 Z" fill="#9c1f31" />
            <path d="M119 128 L121 128 L122 158 L120 164 Z" fill="#c93a4d" opacity="0.55" />
            <path d="M94 78 C99 63 110 57 120 57" fill="none" stroke="url(#ar-ae-rim)" strokeWidth="2.1" />
            <path d="M70 174 C71 143 86 127 103 121" fill="none" stroke="url(#ar-ae-rim)" strokeWidth="1.5" opacity="0.72" />
            <path d="M166 172 C165 144 153 129 137 122" fill="none" stroke="url(#ar-ae-rim)" strokeWidth="1.2" opacity="0.38" />
          </g>

          {/* gooseneck microphone */}
          <g>
            <path d="M63 186 C60 174 56 162 55 151" fill="none" stroke="#3d4a61" strokeWidth="2.4" strokeLinecap="round" />
            <rect x="49.5" y="139" width="11" height="16" rx="5.5" fill="#182133" stroke="#66738a" strokeWidth="0.8" />
            <circle cx="55" cy="144" r="1.6" fill="#a7b3c5" />
            <path d="M52 149 H58" stroke="#0b111c" strokeWidth="0.8" />
          </g>

          {/* podium */}
          <path d="M46 187 H194 L184 200 H56 Z" fill="#070d18" stroke="#5d4820" strokeWidth="1" />
          <rect x="45" y="180" width="150" height="9" rx="4" fill="url(#ar-ae-wood)" stroke="#6f5321" strokeWidth="0.9" />
          <path d="M57 200 L67 258 H173 L183 200 Z" fill="url(#ar-ae-podium)" stroke="#26344f" strokeWidth="1.2" />
          <path d="M67 258 H173" stroke="#ffc72c" strokeWidth="1" opacity="0.32" />
          <rect x="82" y="207" width="76" height="39" rx="3" fill="#040912" stroke="#36445f" strokeWidth="0.8" />
          <text
            x="120"
            y="224"
            textAnchor="middle"
            fill="url(#ar-ae-gold)"
            fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
            fontSize="14"
            fontWeight="700"
            letterSpacing="2.6">
            IPL
          </text>
          <text
            x="120"
            y="238"
            textAnchor="middle"
            fill="#e7ebf4"
            fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
            fontSize="9"
            fontWeight="600"
            letterSpacing="3">
            2027
          </text>
          <line x1="93" y1="244" x2="147" y2="244" stroke="#ffc72c" strokeWidth="0.8" opacity="0.4" />
          <path d="M57 200 H183" stroke="#ffc72c" strokeWidth="1" opacity="0.22" />

          {/* sound block */}
          <ellipse cx="162" cy="197" rx="25" ry="5" fill="#0a0f19" stroke="#43516a" strokeWidth="0.8" />

          {/* brass gavel — remounts on every call */}
          <g
            key={swingKey}
            className="ar-gavel"
            style={{ transformBox: "view-box", transformOrigin: "153px 188px" }}>
            <line x1="153" y1="188" x2="197" y2="138" stroke="url(#ar-ae-wood)" strokeWidth="5.4" strokeLinecap="round" />
            <line x1="155" y1="186" x2="196" y2="140" stroke="#e9c184" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
            <g transform="translate(201 131) rotate(35)">
              <rect x="-21" y="-8" width="42" height="16" rx="4" fill="url(#ar-ae-brass)" stroke="#5a3c0c" strokeWidth="1.2" />
              <rect x="-24" y="-11" width="7" height="22" rx="2" fill="#a97224" />
              <rect x="17" y="-11" width="7" height="22" rx="2" fill="#a97224" />
              <rect x="-15" y="-5.5" width="30" height="2.8" rx="1.4" fill="#ffe6a1" opacity="0.55" />
              <rect x="-18" y="4.5" width="36" height="1.2" rx="0.6" fill="#4b310a" opacity="0.4" />
            </g>
          </g>
        </svg>
      </div>

      <div className={`ar-bubble${status === "sold" ? " is-sold" : ""}`} role="status" aria-live="polite">
        <span>{callText}</span>
        <small>AUCTIONEER</small>
      </div>
    </div>
  );
}
