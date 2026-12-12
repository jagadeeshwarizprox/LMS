/**
 * The Z tile and the "academy" wordmark, drawn in code (there is no logo file).
 *
 * tone="blue"  blue gradient tile, white word: the learner sign-in
 * tone="light" white tile, navy Z, white word: staff pages on dark navy
 * tone="ink"   navy tile, white Z, navy word: staff pages on white
 */
export default function ZLogo({ tone = 'blue', className = '' }) {
  const tile = tone === 'light' ? '#FFFFFF' : tone === 'ink' ? '#0B1D55' : 'url(#zlogo-g)'
  const zed = tone === 'light' ? '#0B1D55' : '#FFFFFF'
  return (
    <span className={`zl-logo zlogo-${tone} ${className}`} role="img" aria-label="Zacademy">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        {tone === 'blue' && (
          <defs>
            <linearGradient id="zlogo-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#1C4FD8" />
              <stop offset="1" stopColor="#071F5E" />
            </linearGradient>
          </defs>
        )}
        <rect x="1" y="1" width="38" height="38" rx="9" fill={tile}
          stroke={tone === 'blue' ? 'rgba(255,255,255,.6)' : 'none'} strokeWidth="1.4" />
        <path d="M11.5 13.5h13.5L12.5 27.5h16" fill="none" stroke={zed} strokeWidth="4.4"
          strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="29.6" cy="12.2" r="2.7" fill="#19D9F2" />
      </svg>
      <span className="zl-word">academy</span>
    </span>
  )
}
