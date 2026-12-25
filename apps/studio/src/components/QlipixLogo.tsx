export function QlipixMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M22 14C14.268 14 8 20.268 8 28V38C8 45.732 14.268 52 22 52H33.5L26.5 43H22C19.239 43 17 40.761 17 38V28C17 25.239 19.239 23 22 23H35C37.761 23 40 25.239 40 28V38C40 39.4 39.42 40.66 38.48 41.56L44.8 48.2C47.42 45.64 49 42.02 49 38V28C49 25.2 48.18 22.6 46.78 20.42L43.2 20.42C41.43 20.42 40 18.99 40 17.22V14H22Z"
      />
      <path
        fill="currentColor"
        d="M31.2 41.5H40.6L49.8 53.2C50.4 53.95 49.86 55 48.9 55H41.4C40.1 55 38.88 54.38 38.12 53.32L31.2 41.5Z"
      />
      <rect x="43" y="13" width="9" height="9" rx="2.4" fill="currentColor" />
      <rect x="52" y="5" width="7" height="7" rx="2" fill="currentColor" />
    </svg>
  )
}

export function QlipixLogo({
  size = 22,
  className = '',
  showWordmark = true,
}: {
  size?: number
  className?: string
  showWordmark?: boolean
}) {
  return (
    <span className={`ql-brand-lockup ${className}`.trim()}>
      <QlipixMark size={size} className="ql-brand-mark" />
      {showWordmark && <span className="ql-brand-wordmark">Qlipix</span>}
    </span>
  )
}
