export function ConstellationArt() {
  const stars: Array<[number, number, number, number]> = [
    [64, 150, 1.5, 0.55],
    [128, 92, 1.1, 0.45],
    [206, 168, 1.8, 0.65],
    [274, 84, 1.1, 0.4],
    [330, 152, 1.3, 0.5],
    [402, 70, 1.5, 0.55],
    [468, 128, 1.1, 0.4],
    [536, 66, 1.7, 0.6],
    [612, 112, 1.2, 0.45],
    [690, 62, 1.4, 0.5],
    [742, 142, 1.1, 0.4],
    [102, 262, 1.2, 0.42],
    [188, 312, 1.5, 0.5],
    [288, 252, 1, 0.35],
    [372, 318, 1.4, 0.5],
    [452, 232, 1.2, 0.42],
    [548, 296, 1.6, 0.55],
    [648, 222, 1.1, 0.4],
    [722, 308, 1.4, 0.5],
    [86, 420, 1.3, 0.42],
    [176, 524, 1.1, 0.38],
    [262, 446, 1.5, 0.48],
    [356, 560, 1.2, 0.4],
    [442, 472, 1.3, 0.45],
    [566, 430, 1.1, 0.38],
    [660, 520, 1.5, 0.5],
    [748, 442, 1.2, 0.42],
    [120, 676, 1.4, 0.46],
    [228, 744, 1.1, 0.36],
    [330, 668, 1.3, 0.42],
    [470, 720, 1.2, 0.4],
    [596, 642, 1.4, 0.46],
    [716, 726, 1.1, 0.36],
    [86, 826, 1.2, 0.4],
    [404, 838, 1.3, 0.42],
    [622, 820, 1.1, 0.35],
  ];

  const constellationA: Array<[number, number]> = [
    [536, 66],
    [612, 112],
    [548, 296],
    [648, 222],
    [690, 62],
    [742, 142],
  ];
  const constellationB: Array<[number, number]> = [
    [188, 312],
    [288, 252],
    [372, 318],
    [262, 446],
    [176, 524],
  ];

  return (
    <svg
      className="auth-art"
      viewBox="0 0 800 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="auth-glow-a" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#6fa8ff" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#6fa8ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="auth-glow-b" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#4fdaca" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#4fdaca" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="auth-orbit" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9ac4ff" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#9ac4ff" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      <circle cx="668" cy="634" r="330" fill="url(#auth-glow-a)" />
      <circle cx="90" cy="790" r="300" fill="url(#auth-glow-b)" />

      {/* Distant orbits of a quiet observatory */}
      <g fill="none" stroke="url(#auth-orbit)">
        <circle cx="664" cy="648" r="132" strokeWidth="1" />
        <circle cx="664" cy="648" r="204" strokeWidth="0.9" strokeDasharray="1 6" />
        <circle cx="664" cy="648" r="288" strokeWidth="0.9" />
        <ellipse cx="664" cy="648" rx="360" ry="150" strokeWidth="0.7" transform="rotate(-24 664 648)" />
      </g>

      {/* A moon low on the horizon */}
      <g transform="translate(606 586)">
        <circle r="64" fill="#0e2044" stroke="#7aa9ff" strokeOpacity="0.28" />
        <path
          d="M28 12a56 56 0 1 0 26 78 47 47 0 0 1-26-78Z"
          fill="#b9d4ff"
          fillOpacity="0.9"
        />
        <circle cx="30" cy="-30" r="2.4" fill="#d8e8ff" fillOpacity="0.85" />
        <circle cx="50" cy="6" r="1.4" fill="#d8e8ff" fillOpacity="0.6" />
      </g>

      {/* Constellations */}
      <g fill="none" stroke="#a9c9ff" strokeWidth="0.8" strokeOpacity="0.24">
        <polyline points={constellationA.map(([x, y]) => `${x},${y}`).join(' ')} />
        <polyline points={constellationB.map(([x, y]) => `${x},${y}`).join(' ')} />
      </g>

      {/* Star field */}
      <g>
        {stars.map(([x, y, r, opacity], index) => (
          <circle key={index} cx={x} cy={y} r={r} fill="#dbe9ff" fillOpacity={opacity} />
        ))}
      </g>

      {/* A few bright sparkles */}
      <g stroke="#e6f0ff" strokeWidth="1" strokeLinecap="round" strokeOpacity="0.6">
        <path d="M330 96v12M324 102h12" />
        <path d="M712 196v10M707 201h10" />
        <path d="M140 588v10M135 593h10" />
        <path d="M566 760v12M560 766h12" />
      </g>
    </svg>
  );
}
