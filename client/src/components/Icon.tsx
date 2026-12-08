import { OCTICON_PATHS, type IconName } from '../lib/octicons.js';

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
}

/** 16px-grid GitHub Octicon rendered as inline SVG. Decorative unless a title is given. */
export default function Icon({ name, size = 16, color = 'currentColor', title, className, style }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill={color}
      className={className}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'text-bottom', ...style }}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title && <title>{title}</title>}
      {OCTICON_PATHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
