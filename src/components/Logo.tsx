export function MoonGlyph({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.2 5.8a10.6 10.6 0 1 0 5.6 14.3 9 9 0 0 1-5.6-14.3Z" fill="currentColor" />
      <path
        d="M24.6 5.4l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3Z"
        fill="currentColor"
        opacity="0.8"
      />
    </svg>
  );
}

export function Brand({
  subtitle = true,
  className = '',
  markSize = 38,
}: {
  subtitle?: boolean;
  className?: string;
  markSize?: number;
}) {
  return (
    <span className={`brand ${className}`}>
      <span className="brand-mark" style={{ width: markSize, height: markSize, borderRadius: Math.round(markSize * 0.32) }}>
        <MoonGlyph size={Math.round(markSize * 0.6)} />
      </span>
      <span className="brand-word">
        <strong>Dreal</strong>
        {subtitle ? <span>Dream journal</span> : null}
      </span>
    </span>
  );
}
