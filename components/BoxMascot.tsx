/** 종이상자를 뒤집어쓴 사람. 눈구멍 안에서 사람 눈이 움직인다. */
export function BoxMascot({ size = 120, thinking = false }: { size?: number; thinking?: boolean }) {
  return (
    <svg
      className={thinking ? "mascot thinking" : "mascot"}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      aria-hidden="true"
    >
      <path d="M18 30 60 20l42 10-42 9z" fill="#b98548" />
      <path d="M18 30 4 40l40 11 16-12z" fill="#e3bd86" />
      <path d="m102 30 14 10-40 11-16-12z" fill="#dab077" />
      <path d="M18 36h84v66a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4z" fill="#d2a262" />
      <path d="M18 30 4 40l40 11 16-12 16 12 40-11-14-10-42 9z" fill="#e3bd86" />
      <path d="M60 39v20" stroke="#b98548" strokeWidth="2" />
      <rect x="29" y="58" width="26" height="17" rx="3" fill="#17232e" />
      <rect x="65" y="58" width="26" height="17" rx="3" fill="#17232e" />
      <g className="eyes">
        <ellipse cx="42" cy="66.5" rx="8" ry="6" fill="#fff" />
        <ellipse cx="78" cy="66.5" rx="8" ry="6" fill="#fff" />
        <g className="pupils" fill="#17232e">
          <circle cx="42" cy="67" r="3.4" />
          <circle cx="78" cy="67" r="3.4" />
        </g>
      </g>
      <text x="60" y="97" textAnchor="middle" className="mascot-text">
        AI임다
      </text>
    </svg>
  );
}
