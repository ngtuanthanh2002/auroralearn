"use client";

import { useId } from "react";

/**
 * Bộ minh họa nhạc cụ vẽ tay bằng SVG, phong cách "chrome xanh + mint" tương lai.
 * Mỗi component tự sinh id gradient để dùng nhiều lần trên cùng trang.
 */

type P = { className?: string };

function useSvgId(prefix: string) {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/* Gradient dùng chung */
function Chrome({ id, from = "#ffffff", mid = "#c3d1ff", to = "#4f6ff0" }: { id: string; from?: string; mid?: string; to?: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={from} />
      <stop offset="0.45" stopColor={mid} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  );
}
function Deep({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stopColor="#5b7cff" />
      <stop offset="0.55" stopColor="#2f4bd8" />
      <stop offset="1" stopColor="#0e186f" />
    </linearGradient>
  );
}
function Flame({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#ffd2a8" />
      <stop offset="0.5" stopColor="#ff7a1a" />
      <stop offset="1" stopColor="#d9560a" />
    </linearGradient>
  );
}
function Mint({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#b6fff0" />
      <stop offset="0.5" stopColor="#17e0bc" />
      <stop offset="1" stopColor="#0b9c85" />
    </linearGradient>
  );
}

export function Headphones({ className }: P) {
  const id = useSvgId("hp");
  return (
    <svg viewBox="0 0 200 190" className={className} aria-hidden>
      <defs>
        <Chrome id={`${id}b`} />
        <Deep id={`${id}c`} />
        <Mint id={`${id}m`} />
      </defs>
      <path d="M36 122 C36 46 164 46 164 122" fill="none" stroke={`url(#${id}b)`} strokeWidth="16" strokeLinecap="round" />
      <path d="M48 100 C56 64 144 64 152 100" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="3" strokeLinecap="round" />
      <rect x="52" y="110" width="18" height="60" rx="9" fill={`url(#${id}m)`} />
      <rect x="130" y="110" width="18" height="60" rx="9" fill={`url(#${id}m)`} />
      <rect x="14" y="100" width="46" height="78" rx="21" fill={`url(#${id}c)`} />
      <rect x="140" y="100" width="46" height="78" rx="21" fill={`url(#${id}c)`} />
      <rect x="21" y="108" width="10" height="44" rx="5" fill="#fff" opacity=".35" />
      <rect x="147" y="108" width="10" height="44" rx="5" fill="#fff" opacity=".35" />
      <circle cx="37" cy="162" r="4" fill="#17e0bc" />
    </svg>
  );
}

export function Vinyl({ className }: P) {
  const id = useSvgId("vy");
  return (
    // xoay cả thẻ <svg> (đĩa tròn nên nhìn y hệt) để GPU xoay layer, không phải vẽ lại SVG mỗi frame
    <svg viewBox="0 0 200 200" className={`animate-spin-slow will-change-transform ${className ?? ""}`} aria-hidden>
      <defs>
        <radialGradient id={`${id}r`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#24308a" />
          <stop offset="0.7" stopColor="#111a52" />
          <stop offset="1" stopColor="#070c2b" />
        </radialGradient>
        <Mint id={`${id}m`} />
      </defs>
      <g>
        <circle cx="100" cy="100" r="94" fill={`url(#${id}r)`} />
        {[84, 76, 68, 60, 52, 44].map((r) => (
          <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="1.2" />
        ))}
        <path d="M100 100 L100 6 A94 94 0 0 1 166 33 Z" fill="#fff" opacity=".1" />
        <path d="M100 100 L100 194 A94 94 0 0 1 34 167 Z" fill="#8fb0ff" opacity=".1" />
        <circle cx="100" cy="100" r="32" fill={`url(#${id}m)`} />
        <path d="M78 96 Q100 80 122 96" fill="none" stroke="#0e186f" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />
        <circle cx="100" cy="100" r="5" fill="#070c2b" />
      </g>
    </svg>
  );
}

export function Guitar({ className }: P) {
  const id = useSvgId("gt");
  return (
    <svg viewBox="0 0 120 320" className={className} aria-hidden>
      <defs>
        <Deep id={`${id}d`} />
        <Chrome id={`${id}n`} from="#ffffff" mid="#e6ecff" to="#9fb3ff" />
        <Mint id={`${id}m`} />
      </defs>
      <path d="M52 46 L49 14 C49 6 57 1 66 3 L73 6 C78 8 78 15 73 19 L68 46 Z" fill={`url(#${id}d)`} />
      {[12, 22, 32].map((y) => (
        <circle key={y} cx="78" cy={y} r="3.2" fill="#e6ecff" />
      ))}
      <rect x="53" y="40" width="14" height="150" rx="3" fill={`url(#${id}n)`} />
      {Array.from({ length: 11 }, (_, i) => (
        <line key={i} x1="53" x2="67" y1={54 + i * 12} y2={54 + i * 12} stroke="#6d80d6" strokeOpacity=".55" strokeWidth="1" />
      ))}
      {[84, 108, 132].map((y) => (
        <circle key={y} cx="60" cy={y} r="2.2" fill="#17e0bc" />
      ))}
      <path
        d="M60 176 C52 166 40 150 28 156 C16 162 22 186 26 200 C30 214 8 226 8 256 C8 292 36 312 62 310 C92 308 114 290 112 258 C110 232 94 222 98 204 C102 188 112 170 100 160 C90 152 74 166 66 176 Z"
        fill={`url(#${id}d)`}
      />
      <path d="M30 210 C40 196 54 192 64 196 C76 200 92 216 92 240 C92 262 76 278 58 280 C38 282 24 268 24 250 C24 232 22 222 30 210 Z" fill="#fff" opacity=".9" />
      <path d="M22 186 C26 176 32 166 40 164" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="3" strokeLinecap="round" />
      <rect x="46" y="220" width="28" height="7" rx="3" fill="#0b1236" />
      <rect x="46" y="240" width="28" height="7" rx="3" fill="#0b1236" />
      <rect x="47" y="268" width="26" height="6" rx="2" fill="#9fb3ff" />
      <circle cx="84" cy="262" r="5" fill={`url(#${id}m)`} />
      <circle cx="80" cy="278" r="5" fill={`url(#${id}m)`} />
      {[55, 57, 59, 61, 63, 65].map((x) => (
        <line key={x} x1={x} x2={x} y1="20" y2="271" stroke="#fff" strokeOpacity=".75" strokeWidth=".6" />
      ))}
    </svg>
  );
}

export function Microphone({ className }: P) {
  const id = useSvgId("mc");
  return (
    <svg viewBox="0 0 120 240" className={className} aria-hidden>
      <defs>
        <Chrome id={`${id}c`} />
        <Deep id={`${id}d`} />
        <Mint id={`${id}m`} />
        <pattern id={`${id}p`} width="7" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 0L7 7M7 0L0 7" stroke="#0e186f" strokeOpacity=".22" strokeWidth="1" />
        </pattern>
      </defs>
      <circle cx="60" cy="54" r="44" fill={`url(#${id}c)`} />
      <circle cx="60" cy="54" r="44" fill={`url(#${id}p)`} />
      <ellipse cx="44" cy="34" rx="16" ry="10" fill="#fff" opacity=".6" transform="rotate(-30 44 34)" />
      <rect x="20" y="90" width="80" height="16" rx="8" fill={`url(#${id}m)`} />
      <path d="M28 106 L92 106 L76 226 C74 234 46 234 44 226 Z" fill={`url(#${id}d)`} />
      <path d="M38 112 L46 112 L52 210 L48 212 Z" fill="#fff" opacity=".22" />
      <rect x="54" y="138" width="12" height="24" rx="6" fill="#0b1236" />
      <circle cx="60" cy="146" r="3" fill="#17e0bc" />
    </svg>
  );
}

export function Drum({ className }: P) {
  const id = useSvgId("dr");
  return (
    <svg viewBox="0 0 220 200" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1b2a8f" />
          <stop offset="0.3" stopColor="#4f6ff0" />
          <stop offset="0.45" stopColor="#c3d1ff" />
          <stop offset="0.6" stopColor="#4f6ff0" />
          <stop offset="1" stopColor="#0e186f" />
        </linearGradient>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d7e0ff" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e6ecff" />
          <stop offset="1" stopColor="#9fb3ff" />
        </linearGradient>
      </defs>
      <path d="M30 96 L30 160 A80 24 0 0 0 190 160 L190 96 Z" fill={`url(#${id}b)`} />
      {[52, 82, 110, 138, 168].map((x) => (
        <rect key={x} x={x - 3} y="108" width="6" height="44" rx="3" fill="#fff" opacity=".7" />
      ))}
      <path d="M30 160 A80 24 0 0 0 190 160" fill="none" stroke="#c3d1ff" strokeWidth="5" />
      <ellipse cx="110" cy="96" rx="80" ry="24" fill={`url(#${id}h)`} stroke="#c3d1ff" strokeWidth="5" />
      <ellipse cx="96" cy="92" rx="34" ry="8" fill="#fff" opacity=".8" />
      <line x1="44" y1="18" x2="138" y2="84" stroke={`url(#${id}s)`} strokeWidth="7" strokeLinecap="round" />
      <line x1="180" y1="12" x2="96" y2="82" stroke={`url(#${id}s)`} strokeWidth="7" strokeLinecap="round" />
      <circle cx="44" cy="18" r="6" fill="#17e0bc" />
      <circle cx="180" cy="12" r="6" fill="#17e0bc" />
    </svg>
  );
}

export function Synth({ className }: P) {
  const id = useSvgId("sy");
  const whites = 14;
  const kw = 228 / whites;
  const blackAfter = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12];
  return (
    <svg viewBox="0 0 260 120" className={className} aria-hidden>
      <defs>
        <Deep id={`${id}d`} />
        <Chrome id={`${id}c`} />
        <Mint id={`${id}m`} />
      </defs>
      <rect x="4" y="8" width="252" height="104" rx="16" fill={`url(#${id}d)`} />
      <rect x="10" y="12" width="240" height="6" rx="3" fill="#fff" opacity=".25" />
      <rect x="16" y="22" width="228" height="26" rx="8" fill="#0b1236" opacity=".75" />
      {[34, 58, 82].map((x) => (
        <g key={x}>
          <circle cx={x} cy="35" r="8" fill={`url(#${id}c)`} />
          <line x1={x} y1="35" x2={x + 4} y2="30" stroke="#0e186f" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
      <rect x="100" y="27" width="70" height="16" rx="4" fill={`url(#${id}m)`} />
      <path d="M104 35 Q110 28 116 35 T128 35 T140 35 T152 35 T164 35" fill="none" stroke="#0e186f" strokeWidth="1.6" />
      {[184, 198, 212, 226].map((x, i) => (
        <rect key={x} x={x} y="29" width="10" height="12" rx="3" fill={i % 2 ? "#17e0bc" : "#ff7a1a"} />
      ))}
      {Array.from({ length: whites }, (_, i) => (
        <rect
          key={i}
          x={16 + i * kw}
          y="54"
          width={kw - 1.6}
          height="50"
          rx="3"
          fill="#fff"
          style={{ animation: `key-glow 3.2s ${i * 0.22}s infinite` }}
        />
      ))}
      {blackAfter.map((i) => (
        <rect key={i} x={16 + (i + 1) * kw - 5.5} y="54" width="10" height="30" rx="2" fill="#0b1236" />
      ))}
    </svg>
  );
}

export function Cassette({ className }: P) {
  const id = useSvgId("cs");
  return (
    <svg viewBox="0 0 220 140" className={className} aria-hidden>
      <defs>
        <Chrome id={`${id}c`} from="#ffffff" mid="#dfe7ff" to="#9fb3ff" />
        <Mint id={`${id}m`} />
      </defs>
      <rect x="4" y="4" width="212" height="132" rx="14" fill={`url(#${id}c)`} />
      <rect x="20" y="16" width="180" height="74" rx="8" fill="#0e186f" />
      <rect x="20" y="16" width="180" height="12" rx="6" fill="#ff7a1a" />
      <rect x="20" y="78" width="180" height="6" fill="#2f4bd8" />
      <text x="30" y="70" fill="#fff" fontSize="9" fontWeight="700" letterSpacing="2" fontFamily="sans-serif">
        AURORA MIX
      </text>
      <rect x="62" y="38" width="96" height="30" rx="15" fill="#070c2b" />
      <path d="M82 66 L138 66" stroke="#4b3a2a" strokeWidth="3" />
      {[82, 138].map((cx) => (
        <g key={cx} className="animate-spin-slow" style={{ transformBox: "fill-box", transformOrigin: "center" }}>
          <circle cx={cx} cy="53" r="11" fill="#fff" />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <rect key={a} x={cx - 1.5} y="44" width="3" height="5" rx="1" fill="#0e186f" transform={`rotate(${a} ${cx} 53)`} />
          ))}
          <circle cx={cx} cy="53" r="3" fill="#0e186f" />
        </g>
      ))}
      <path d="M46 136 L58 104 L162 104 L174 136 Z" fill="#c3d1ff" />
      {[70, 110, 150].map((x) => (
        <circle key={x} cx={x} cy="120" r="4" fill="#0e186f" opacity=".45" />
      ))}
    </svg>
  );
}

export function Metronome({ className }: P) {
  const id = useSvgId("mt");
  return (
    <svg viewBox="0 0 140 200" className={className} aria-hidden>
      <defs>
        <Deep id={`${id}d`} />
        <Chrome id={`${id}c`} />
        <Mint id={`${id}m`} />
      </defs>
      <path d="M22 188 L118 188 L88 20 Q70 6 52 20 Z" fill={`url(#${id}d)`} />
      <path d="M42 170 L98 170 L80 42 Q70 34 60 42 Z" fill={`url(#${id}c)`} opacity=".9" />
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1={66 - i * 0.2} x2={74 + i * 0.2} y1={56 + i * 14} y2={56 + i * 14} stroke="#0e186f" strokeOpacity=".4" strokeWidth="1.4" />
      ))}
      <g className="animate-swing" style={{ transformBox: "view-box", transformOrigin: "70px 166px" }}>
        <line x1="70" y1="166" x2="70" y2="38" stroke="#0e186f" strokeWidth="3" strokeLinecap="round" />
        <rect x="61" y="72" width="18" height="14" rx="3" fill={`url(#${id}m)`} />
      </g>
      <circle cx="70" cy="166" r="5" fill="#0e186f" />
      <rect x="14" y="182" width="112" height="14" rx="7" fill="#0b1236" />
    </svg>
  );
}

export function Violin({ className }: P) {
  const id = useSvgId("vl");
  return (
    <svg viewBox="0 0 100 300" className={className} aria-hidden>
      <defs>
        <Chrome id={`${id}c`} from="#e6ecff" mid="#6f8cff" to="#1b2a8f" />
        <Mint id={`${id}m`} />
      </defs>
      <circle cx="50" cy="15" r="9" fill={`url(#${id}c)`} />
      <circle cx="50" cy="15" r="4" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" />
      <rect x="44" y="20" width="12" height="26" rx="4" fill="#0b1236" />
      {[27, 37].map((y) => (
        <g key={y}>
          <rect x="35" y={y} width="9" height="4" rx="2" fill="#17e0bc" />
          <rect x="56" y={y + 4} width="9" height="4" rx="2" fill="#17e0bc" />
        </g>
      ))}
      <path
        d="M50 112 C70 112 86 120 86 140 C86 160 72 166 72 180 C72 194 92 200 92 230 C92 268 72 288 50 288 C28 288 8 268 8 230 C8 200 28 194 28 180 C28 166 14 160 14 140 C14 120 30 112 50 112 Z"
        fill={`url(#${id}c)`}
      />
      <path d="M22 134 C24 122 34 118 44 118" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="3" strokeLinecap="round" />
      <path d="M45 40 L55 40 L57 214 L43 214 Z" fill="#0b1236" />
      <path d="M33 196 C29 204 37 210 33 222" fill="none" stroke="#0b1236" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M67 196 C63 204 71 210 67 222" fill="none" stroke="#0b1236" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M38 234 L62 234 L60 240 L40 240 Z" fill="#fff" />
      <path d="M44 246 L56 246 L58 278 Q50 284 42 278 Z" fill="#0b1236" />
      {[47, 49, 51, 53].map((x) => (
        <line key={x} x1={x} x2={x} y1="26" y2="250" stroke="#fff" strokeOpacity=".85" strokeWidth=".5" />
      ))}
    </svg>
  );
}

export function Maracas({ className }: P) {
  const id = useSvgId("mr");
  return (
    <svg viewBox="0 0 160 200" className={className} aria-hidden>
      <defs>
        <Flame id={`${id}m`} />
        <Deep id={`${id}d`} />
      </defs>
      <g transform="rotate(-18 60 110)">
        <rect x="54" y="96" width="12" height="90" rx="6" fill="#0e186f" />
        <ellipse cx="60" cy="58" rx="34" ry="46" fill={`url(#${id}m)`} />
        <path d="M30 50 Q45 40 60 50 T90 50" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".85" />
        <path d="M28 70 Q44 60 60 70 T92 70" fill="none" stroke="#0e186f" strokeWidth="3" strokeLinecap="round" opacity=".35" />
        <ellipse cx="48" cy="34" rx="9" ry="6" fill="#fff" opacity=".6" />
      </g>
      <g transform="rotate(16 104 110)">
        <rect x="98" y="100" width="12" height="88" rx="6" fill="#0b1236" />
        <ellipse cx="104" cy="62" rx="32" ry="44" fill={`url(#${id}d)`} />
        <path d="M76 56 Q90 46 104 56 T132 56" fill="none" stroke="#17e0bc" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="92" cy="40" rx="8" ry="5" fill="#fff" opacity=".45" />
      </g>
    </svg>
  );
}

export function BeamedNotes({ className }: P) {
  const id = useSvgId("bn");
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7cf5dd" />
          <stop offset="1" stopColor="#4f7bff" />
        </linearGradient>
      </defs>
      <ellipse cx="30" cy="94" rx="15" ry="11" transform="rotate(-22 30 94)" fill={`url(#${id}g)`} />
      <ellipse cx="88" cy="82" rx="15" ry="11" transform="rotate(-22 88 82)" fill={`url(#${id}g)`} />
      <rect x="39" y="22" width="6" height="72" rx="2" fill={`url(#${id}g)`} />
      <rect x="97" y="10" width="6" height="72" rx="2" fill={`url(#${id}g)`} />
      <path d="M39 22 L103 10 L103 28 L39 40 Z" fill={`url(#${id}g)`} />
    </svg>
  );
}

export function EighthNote({ className }: P) {
  const id = useSvgId("en");
  return (
    <svg viewBox="0 0 80 120" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#8fb0ff" />
        </linearGradient>
      </defs>
      <ellipse cx="26" cy="96" rx="16" ry="12" transform="rotate(-22 26 96)" fill={`url(#${id}g)`} />
      <rect x="36" y="10" width="6" height="86" rx="2" fill={`url(#${id}g)`} />
      <path d="M42 10 C48 30 72 36 64 66 C70 42 54 36 42 32 Z" fill={`url(#${id}g)`} />
    </svg>
  );
}

export function Sparkle({ className }: P) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <path d="M50 0 C54 34 66 46 100 50 C66 54 54 66 50 100 C46 66 34 54 0 50 C34 46 46 34 50 0 Z" fill="currentColor" />
    </svg>
  );
}
