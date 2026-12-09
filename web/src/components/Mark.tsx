/** Sharik mark: a Petra stepped stone with the three dots of ش cut through it. */
const STEP = "M10 92V44H22V31H34V18H66V31H78V44H90V92Z";
const hole = (cx: number, cy: number, r = 7) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const FACE = `${STEP}${hole(50, 55)}${hole(38.5, 74)}${hole(61.5, 74)}`;

export default function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 104 104" aria-hidden="true">
      <defs>
        <linearGradient id="sharik-mark" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#EE9165" />
          <stop offset="1" stopColor="#A9431F" />
        </linearGradient>
      </defs>
      {[6, 5, 4, 3, 2, 1].map((k) => (
        <path key={k} d={STEP} fill="#5E2410" transform={`translate(${k * 0.7} ${k})`} />
      ))}
      <path d={FACE} fill="url(#sharik-mark)" fillRule="evenodd" />
    </svg>
  );
}
