/** The PULSE brand symbol, from the brand kit (pulse-symbol.svg). */
export function PulseSymbol({ size = 32, mono = false }: { size?: number; mono?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="8 20 106 104" aria-hidden="true">
      <defs>
        <linearGradient id="pulse-symbol-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#35DDB6" /><stop offset="58%" stopColor="#65CDB5" /><stop offset="100%" stopColor="#F1B95F" />
        </linearGradient>
      </defs>
      <g fill={mono ? "currentColor" : "url(#pulse-symbol-grad)"}>
        <path d="M12 72 L36 32 Q40 25 49 25 H91 Q111 25 111 45 Q111 65 91 65 H58 L43 81 H21 L43 56 H88 Q94 56 94 46 Q94 36 88 36 H51 Q47 36 44 41 L27 72 Z" />
        <path d="M55 70 H88 Q108 70 108 88 Q108 106 88 106 H61 L47 120 H25 L52 93 H85 Q92 93 92 87 Q92 81 85 81 H45 Z" opacity=".96" />
      </g>
    </svg>
  );
}
