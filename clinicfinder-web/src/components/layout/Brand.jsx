import { tx } from '../../lib/i18n';
import { Link } from 'react-router-dom';
import { useId } from 'react';
import { cx } from '../../lib/format';

/**
 * The logo. The teal tile is drawn inside the SVG (not only as a CSS background), because browsers drop
 * CSS backgrounds when printing or saving as PDF – that left a white heartbeat on white paper.
 */
export function BrandMark({ size = 34 }) {
  const gradient = `bm-${useId().replace(/:/g, '')}`;
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden>
      <svg className="brand-mark-svg" viewBox="0 0 34 34" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2fb7a6" />
            <stop offset="1" stopColor="#0d5f59" />
          </linearGradient>
        </defs>
        <rect width="34" height="34" rx="10" fill={`url(#${gradient})`} />
        <g transform="translate(6 6) scale(0.9167)" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 12.5h4l2-4.5 3.2 9 2.6-6.5 1.4 2h5.8" />
        </g>
      </svg>
    </span>
  );
}

export function Brand({ to = '/', light, className }) {
  return (
    <Link to={to} className={cx('brand', light && 'light', className)} aria-label={tx('ClinicFinder home')}>
      <BrandMark />
      <span>ClinicFinder</span>
    </Link>
  );
}
