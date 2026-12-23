import type { ReactNode } from 'react';

/** Line drawings on a 24 unit grid, all with the same stroke. */
const DRAWINGS = {
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
  pause: <path d="M8.5 6v12M15.5 6v12" strokeWidth="2.6" />,
  turn: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20.2 3.6v4h-4" />
    </>
  ),
  xray: (
    <>
      <circle cx="12" cy="12" r="8" strokeDasharray="2.6 2.4" />
      <circle cx="12" cy="12" r="3.4" />
    </>
  ),
  section: (
    <>
      <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none" opacity=".3" />
      <path d="M12 4a8 8 0 1 0 0 16" />
      <path d="M12 2.5v19" />
      <path d="M15.5 5a8 8 0 0 1 0 14" strokeDasharray="1.6 2.4" />
    </>
  ),
  layers: (
    <>
      <path d="m12 4 8 4-8 4-8-4z" />
      <path d="m4 12 8 4 8-4M4 16l8 4 8-4" />
    </>
  ),
  labels: (
    <>
      <circle cx="7" cy="16.5" r="2.6" fill="currentColor" />
      <path d="M8.8 14.6 13 9h7" />
      <path d="M13 5.5h7" />
    </>
  ),
  sound: (
    <>
      <path d="M4.5 9.7v4.6h3l4 3.4V6.3l-4 3.4z" />
      <path d="M15 9.3a4 4 0 0 1 0 5.4M17.5 6.8a7.5 7.5 0 0 1 0 10.4" />
    </>
  ),
  wide: <path d="M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5" />,
  reset: (
    <>
      <path d="M4 12a8 8 0 1 0 2.6-5.9" />
      <path d="M3.8 3.6v4h4" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  back: <path d="M19 12H5.5M11 6l-6 6 6 6" />,
  hide: <path d="m17.5 6.5-5.5 5.5 5.5 5.5M11 6.5 5.5 12l5.5 5.5" />,
  planetary: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <circle cx="12" cy="12" r="2.6" />
      <circle cx="12" cy="6.4" r="2.6" />
      <circle cx="7.2" cy="14.8" r="2.6" />
      <circle cx="16.8" cy="14.8" r="2.6" />
    </>
  ),
  motor: (
    <>
      <rect x="3.5" y="7" width="12.5" height="10" rx="2" />
      <path d="M16 10.500h2v3h-2M18 12h3.500M7 10v4M10 10v4M13 10v4" />
    </>
  ),
  weight: (
    <>
      <path d="M12 2.500V10" />
      <path d="M9 10h6v9.500a1.5 1.5 0 0 1-1.5 1.500h-3A1.5 1.5 0 0 1 9 19.500z" />
    </>
  ),
  load: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 3.500v3M12 17.500v3M3.5 12h3M17.5 12h3" />
    </>
  ),
  balance: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 12a1.7 1.7 0 1 1-1.7 1.800c0-2.3 1.9-3.8 4-3.2" />
    </>
  ),
  pendulum: (
    <>
      <path d="M8 3h8M12 3l3.2 11.8" />
      <circle cx="16" cy="17.6" r="3" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  wind: (
    <path d="M12 12a1.6 1.6 0 0 1 3 .8c0 2-2 3.4-4 3a4.9 4.9 0 0 1-3.8-5.6C7.7 7 10.6 5 13.7 5.600a7.3 7.3 0 0 1 5.6 7.8" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.500V12l3 2" />
    </>
  ),
  beat: <path d="M3.5 12h4l2.5-6 4 12 2.5-6h4" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="8.2" strokeDasharray="2.58 2.58" strokeWidth="2.4" />
      <circle cx="12" cy="12" r="1.6" />
    </>
  ),
  ratio: (
    <>
      <circle cx="7" cy="12" r="3.2" />
      <circle cx="16" cy="12" r="5.2" />
    </>
  ),
  speed: (
    <>
      <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
      <path d="m12 13.5 3.5-4.5" />
    </>
  ),
  strength: (
    <>
      <path d="M6 19.500h12l-1.5-9h-9z" />
      <circle cx="12" cy="7.3" r="2.8" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof DRAWINGS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {DRAWINGS[name]}
    </svg>
  );
}
