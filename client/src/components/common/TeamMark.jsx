export function TeamMark({ code, color = '#38BDF8', size = 28 }) {
  const isHarbour = code === 'HK';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="5"
        fill="#101827"
        stroke={color}
        strokeWidth="2"
      />
      {isHarbour ? (
        <path d="M9 21L16 9L23 21H9Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      ) : (
        <path
          d="M9 22V10H23M9 16H19M19 16L23 22"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
