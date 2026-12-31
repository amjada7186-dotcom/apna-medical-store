// Original drawings for the login screen. Decorative only, so hidden from screen readers.
type Props = { className?: string };

const Svg = ({ className, box, children }: Props & { box: string; children: React.ReactNode }) => (
  <svg viewBox={box} className={className} aria-hidden="true" focusable="false">{children}</svg>
);

export const MedicineArt = ({ className }: Props) => (
  <Svg className={className} box="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill="#dbeafe" />
    <rect x="24" y="30" width="34" height="50" rx="7" fill="#1d4ed8" />
    <rect x="28" y="20" width="26" height="12" rx="3" fill="#1e3a8a" />
    <rect x="29" y="44" width="24" height="22" rx="3" fill="#fff" />
    <path d="M38 48h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#10b981" />
    <g transform="rotate(35 68 66)">
      <rect x="60" y="48" width="16" height="36" rx="8" fill="#f59e0b" />
      <path d="M60 66h16v10a8 8 0 0 1-16 0z" fill="#fff" />
    </g>
  </Svg>
);

export const DeliveryArt = ({ className }: Props) => (
  <Svg className={className} box="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill="#d1fae5" />
    <rect x="14" y="34" width="44" height="32" rx="5" fill="#059669" />
    <path d="M58 44h16l12 13v9H58z" fill="#10b981" />
    <path d="M65 49h8l6 7H65z" fill="#ecfdf5" />
    <path d="M32 40h8v7h7v8h-7v7h-8v-7h-7v-8h7z" fill="#fff" />
    <g fill="#064e3b"><circle cx="29" cy="68" r="8" /><circle cx="72" cy="68" r="8" /></g>
    <g fill="#fff"><circle cx="29" cy="68" r="3" /><circle cx="72" cy="68" r="3" /></g>
  </Svg>
);

export const RxArt = ({ className }: Props) => (
  <Svg className={className} box="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill="#fef3c7" />
    <rect x="28" y="18" width="44" height="62" rx="6" fill="#fff" stroke="#b45309" strokeWidth="3" />
    <text x="36" y="40" fontSize="18" fontWeight="bold" fill="#1d4ed8" fontFamily="Georgia, serif">Rx</text>
    <path d="M36 50h28M36 58h28M36 66h16" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
    <circle cx="70" cy="72" r="15" fill="#1d4ed8" />
    <path d="M70 80V65m-7 6 7-7 7 7" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const CareArt = ({ className }: Props) => (
  <Svg className={className} box="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill="#ffe4e6" />
    <path d="M50 80C22 62 18 46 22 36c5-13 22-14 28-2 6-12 23-11 28 2 4 10 0 26-28 44z" fill="#e11d48" />
    <path d="M22 52h16l6-13 10 24 7-11h17" stroke="#fff" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const BagArt = ({ className }: Props) => (
  <Svg className={className} box="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill="#e0e7ff" />
    <path d="M37 38v-6a13 13 0 0 1 26 0v6" stroke="#312e81" strokeWidth="5" fill="none" />
    <path d="M24 36h52l-4 44a6 6 0 0 1-6 5H34a6 6 0 0 1-6-5z" fill="#4f46e5" />
    <circle cx="50" cy="60" r="15" fill="#fff" />
    <path d="M46 51h8v5h5v8h-5v5h-8v-5h-5v-8h5z" fill="#4f46e5" />
  </Svg>
);

export const HeroArt = ({ className }: Props) => (
  <Svg className={className} box="0 0 420 220">
    <ellipse cx="210" cy="196" rx="190" ry="18" fill="#0f172a" opacity=".18" />
    {/* shopping bag */}
    <path d="M167 70V54a43 43 0 0 1 86 0v16" stroke="#fde68a" strokeWidth="9" fill="none" />
    <path d="M134 66h152l-10 120a12 12 0 0 1-12 11H156a12 12 0 0 1-12-11z" fill="#fff" />
    <circle cx="210" cy="128" r="36" fill="#10b981" />
    <path d="M200 106h20v12h12v20h-12v12h-20v-12h-12v-20h12z" fill="#fff" />
    {/* syrup bottle */}
    <rect x="70" y="98" width="56" height="96" rx="12" fill="#f59e0b" />
    <rect x="80" y="76" width="36" height="24" rx="5" fill="#fff" />
    <rect x="78" y="126" width="40" height="40" rx="6" fill="#fff" />
    <path d="M94 133h8v9h9v8h-9v9h-8v-9h-9v-8h9z" fill="#d97706" />
    {/* medicine strip */}
    <g transform="rotate(12 340 140)">
      <rect x="308" y="86" width="66" height="108" rx="10" fill="#dbeafe" />
      {[104, 130, 156, 178].map((y) => (
        <g key={y} fill="#1d4ed8"><circle cx="326" cy={y} r="9" /><circle cx="356" cy={y} r="9" /></g>
      ))}
    </g>
    {/* capsules */}
    <g transform="rotate(-35 60 50)"><rect x="34" y="40" width="52" height="22" rx="11" fill="#fff" /><path d="M60 40h15a11 11 0 0 1 0 22H60z" fill="#fb7185" /></g>
    <g transform="rotate(30 350 40)"><rect x="326" y="30" width="48" height="20" rx="10" fill="#fde68a" /><path d="M350 30h14a10 10 0 0 1 0 20h-14z" fill="#34d399" /></g>
    <path d="M290 40h8v-8h8v8h8v8h-8v8h-8v-8h-8z" fill="#fff" opacity=".7" />
  </Svg>
);
