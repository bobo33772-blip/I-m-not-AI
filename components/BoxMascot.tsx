import { BOX, EYE_Y, EYES } from "@/lib/mascot";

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
      {BOX.map(({ d, fill }) => (
        <path key={d} d={d} fill={fill} />
      ))}
      <g className="eyes" fill="#fff">
        {EYES.map((x) => (
          <ellipse key={x} cx={x} cy={EYE_Y} rx="8" ry="6" />
        ))}
        <g className="pupils" fill="#17232e">
          {EYES.map((x) => (
            <circle key={x} cx={x} cy={EYE_Y + 0.5} r="3.4" />
          ))}
        </g>
      </g>
      <text x="60" y="97" textAnchor="middle" className="mascot-text">
        AI임다
      </text>
    </svg>
  );
}
