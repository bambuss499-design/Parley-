/**
 * The Parley mark, drawn from the same path as brand/parley-mark.svg: a P with
 * a flat top, a squared stem, a round bowl and a diagonal tail.
 *
 * One solid colour only. It inherits `currentColor`, so it prints as ink on
 * paper or paper on ink without a second asset.
 */
interface ParleyMarkProps {
  size?: number;
  /** Solid tile behind the glyph, for launchers and empty states. */
  tile?: boolean;
  className?: string;
  title?: string;
}

/** The glyph as one closed outline, unchanged from the original icon. */
const GLYPH = 'M7 6h5.2a3.7 3.7 0 010 7.4H10.2V17L7 14.2V6z';

/**
 * On a tile the glyph is centred at 0.62 of the edge, which is the same ratio
 * the launcher icons use, so the in-app mark and the app icon read alike.
 * Derived from the glyph's box (x 7…15.9, y 6…17), not eyeballed.
 */
const TILE_TRANSFORM = 'translate(-3.489 -3.556) scale(1.353)';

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
      <g transform={tile ? TILE_TRANSFORM : undefined}>
        <path
          d={GLYPH}
          fill={tile ? 'var(--surface, #F2F1EC)' : 'currentColor'}
        />
      </g>
    </svg>
  );
}
