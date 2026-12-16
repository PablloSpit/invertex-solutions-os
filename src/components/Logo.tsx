export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo" aria-label="InVertex Solutions">
      <svg viewBox="0 0 64 64" role="img" aria-hidden="true" className="logo-mark">
        <rect width="64" height="64" rx="14" fill="#0A1628" />
        <path d="M14 48V16h8v32z" fill="#fff" />
        <path d="M30 48 40 16h8L38 48z" fill="#0057FF" />
        <path d="M42 48V16h8v32z" fill="#fff" />
      </svg>
      {!compact && (
        <span className="logo-text">
          <strong>INVERTEX</strong>
          <small>SOLUTIONS OS</small>
        </span>
      )}
    </span>
  );
}
