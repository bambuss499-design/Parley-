/**
 * The Parley mark, drawn from the same geometry as brand/parley-mark.svg:
 * a stem, a bowl joined into it, and a counter punched through.
 *
 * One solid colour only. It inherits `currentColor`, so it prints as ink on
 * paper or paper on ink without a second asset.
 */
interface ParleyMarkProps {
  size?: number;
  /** Rounded ink tile behind a paper glyph, for launchers and empty states. */
  tile?: boolean;
  className?: string;
  title?: string;
}

const STEM = 'M7 5.9H9.6V18.1H7Z';
const BOWL =
  'M9.95 5.9H9.95A2.95 2.95 0 0 1 12.9 8.85V9.55A2.95 2.95 0 0 1 9.95 12.5H9.95A2.95 2.95 0 0 1 7 9.55V8.85A2.95 2.95 0 0 1 9.95 5.9Z';
const COUNTER =
  'M10.725 7.95H10.725A0.825 0.825 0 0 0 11.55 8.775V9.625A0.825 0.825 0 0 0 10.725 10.45H10.725A0.825 0.825 0 0 0 9.9 9.625V8.775A0.825 0.825 0 0 0 10.725 7.95Z';

export function ParleyMark({ size = 24, tile = false, className, title }: ParleyMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {tile ? <rect width="24" height="24" rx="5.4" fill="currentColor" /> : null}
      <g transform={tile ? 'translate(-0.136 -2.636) scale(1.22)' : undefined}>
        <path
          d={`${STEM}${BOWL}${COUNTER}`}
          fillRule="nonzero"
          fill={tile ? 'var(--surface, #F2F1EC)' : 'currentColor'}
        />
      </g>
    </svg>
  );
}
