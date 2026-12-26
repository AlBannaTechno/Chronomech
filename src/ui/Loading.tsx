import type { ReactNode } from 'react';

/**
 * Two gears that turn while something is on its way, with a word on what. They are the same as on the page before
 * the app is there, and `index.html` has their style, so that nothing jumps when the app takes over. It shows
 * after a moment only, so that what is quick does not flicker.
 */
export function Loading({ children }: { children?: ReactNode }) {
  return (
    <div className="loading late" role="status">
      <Cogs />
      {children && <p>{children}</p>}
    </div>
  );
}

export const Cogs = () => (
  <span className="cogs">
    {[-11.2, -29.2].map((turn) => (
      <svg key={turn} viewBox="-16 -16 32 32" aria-hidden="true">
        <g transform={`rotate(${turn})`}>
          <circle r="11" />
          <circle r="7.6" />
        </g>
      </svg>
    ))}
  </span>
);
