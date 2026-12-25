import type { ReactNode } from 'react';
import type { Part } from '../engine/design';
import { DRAWINGS as PARTS } from './parts';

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
  sound: (
    <>
      <path d="M4.5 9.7v4.6h3l4 3.4V6.3l-4 3.4z" />
      <path d="M15 9.3a4 4 0 0 1 0 5.4M17.5 6.8a7.5 7.5 0 0 1 0 10.4" />
    </>
  ),
  back: <path d="M19 12H5.5M11 6l-6 6 6 6" />,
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
      <path d="M16 10.5h2v3h-2M18 12h3.5M7 10v4M10 10v4M13 10v4" />
    </>
  ),
  weight: (
    <>
      <path d="M12 2.5V10" />
      <path d="M9 10h6v9.5a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 19.5z" />
    </>
  ),
  load: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" />
    </>
  ),
  balance: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 12a1.7 1.7 0 1 1-1.7 1.8c0-2.3 1.9-3.8 4-3.2" />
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
    <path d="M12 12a1.6 1.6 0 0 1 3 .8c0 2-2 3.4-4 3a4.9 4.9 0 0 1-3.8-5.6C7.7 7 10.6 5 13.7 5.6a7.3 7.3 0 0 1 5.6 7.8" />
  ),
  select: <path d="M6 3.5v15l4-3.6 2.4 5.6 2.6-1.1-2.4-5.5h5.4z" />,
  plate: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 9.5v5M9.5 12h5" />
    </>
  ),
  rect: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="1" />
      <path d="M12 9.5v5M9.5 12h5" />
    </>
  ),
  bridge: (
    <>
      <path d="M5.2 18.4a3 3 0 0 1-.4-5.2L14.6 5a3.7 3.7 0 0 1 5 5.3l-9.7 7.5a4 4 0 0 1-4.7.6z" />
      <circle cx="6.9" cy="15.7" r=".9" />
      <circle cx="16.7" cy="7.8" r=".9" />
    </>
  ),
  arbor: (
    <>
      <path d="M10 5h4v14h-4zM11.2 2.5h1.6V5M11.2 19v2.5h1.6V19" />
    </>
  ),
  spur: (
    <>
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="8.2" strokeDasharray="2.58 2.58" strokeWidth="2.4" />
      <circle cx="12" cy="12" r="1.6" />
    </>
  ),
  helical: (
    <>
      <rect x="3.5" y="7" width="17" height="10" />
      <path d="m5 17 3-10M9 17l3-10M13 17l3-10M17 17l3-10" />
    </>
  ),
  internal: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="6.2" strokeDasharray="2.44 2.44" strokeWidth="2.4" />
    </>
  ),
  bevel: (
    <>
      <path d="M3 18.5h13l-3.5-5h-6z" />
      <path d="M20.5 3.5v12l-4.5-3.2V6.7z" />
    </>
  ),
  worm: (
    <>
      <rect x="4" y="4" width="16" height="6" rx="1" />
      <path d="m7 10 2-6M11 10l2-6M15 10l2-6" />
      <path d="M5 20.5a7 7 0 0 1 14 0" />
      <path d="M5 20.5a7 7 0 0 1 14 0" strokeDasharray="2 2" strokeWidth="3" />
    </>
  ),
  hands: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 6v6l4 2.5" />
    </>
  ),
  seconds: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M10 15.5 16 7" />
      <circle cx="12" cy="12.6" r="1.2" fill="currentColor" />
    </>
  ),
  measure: <path d="M2.5 16.5 16.5 2.5l5 5-14 14zM6 13l2 2M9 10l3 3M12 7l2 2" />,
  undo: <path d="M8.5 5 4 9.5 8.5 14M4.5 9.5H15a5 5 0 0 1 0 10h-4" />,
  redo: <path d="M15.5 5 20 9.5 15.5 14M19.5 9.5H9a5 5 0 0 0 0 10h4" />,
  shown: (
    <>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  hidden: <path d="M4 14.5C6 17 8.6 18.2 12 18.2s6-1.2 8-3.7M12 18.2v3M6.3 17 4.5 19.5M17.7 17l1.8 2.5" />,
  locked: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  free: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5" />
      <path d="M8.5 10.5V7a3.5 3.5 0 0 1 6.8-1.2" />
    </>
  ),
  bin: <path d="M4.5 6.5h15M9.5 6.5v-2h5v2M6.5 6.5l1 13.5h9l1-13.5M10.5 10v6.5M13.5 10v6.5" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="1.5" />
      <path d="M15.5 8.5V4H4v11.5h4.5" />
    </>
  ),
  group: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" strokeDasharray="3 2.67" />
      <circle cx="9" cy="9.5" r="2.7" />
      <circle cx="14.8" cy="14.5" r="2.7" />
    </>
  ),
  column: (
    <>
      <path d="M12 3v18" strokeDasharray="2.5 2" />
      <circle cx="12" cy="7.5" r="3" />
      <circle cx="12" cy="16.5" r="3" />
    </>
  ),
  row: (
    <>
      <path d="M3 12h18" strokeDasharray="2.5 2" />
      <circle cx="7.5" cy="12" r="3" />
      <circle cx="16.5" cy="12" r="3" />
    </>
  ),
  mirrorX: <path d="M12 3v18M9 6.5v11H3.5zM15 6.5v11h5.5z" />,
  mirrorY: <path d="M3 12h18M6.5 9h11V3.5zM6.5 15h11v5.5z" />,
  left: <path d="M4 5v5h5M4.5 9.5A8.2 8.2 0 1 1 5 15.5" />,
  right: <path d="M20 5v5h-5M19.5 9.5A8.2 8.2 0 1 0 19 15.5" />,
  alert: <path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.1" />,
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  snap: (
    <>
      <path d="M4 8h16M4 16h16M8 4v16M16 4v16" strokeWidth="1" />
      <circle cx="16" cy="8" r="2.8" fill="currentColor" stroke="none" />
    </>
  ),
  follow: (
    <>
      <circle cx="6.5" cy="8" r="3.7" />
      <circle cx="16" cy="13" r="5.7" />
      <path d="M6.5 8 16 13" />
    </>
  ),
  enlarge: <path d="M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5" />,
  down: <path d="m6 9.5 6 6 6-6" />,
} satisfies Record<string, ReactNode>;

type Own = keyof typeof DRAWINGS;
/** Icons that have another name than their part. */
const ALIKE: Partial<Record<Part['kind'], Own>> = {
  ...{ gear: 'spur', spring: 'wind', brake: 'load', escapement: 'balance', hand: 'hands' },
};
export type IconName = Own | Part['kind'];

function drawn(name: IconName): ReactNode {
  if (name in DRAWINGS) return DRAWINGS[name as Own];
  const kind = name as Part['kind'];
  const like = ALIKE[kind];
  return PARTS[kind].icon ?? (like && DRAWINGS[like]);
}

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {drawn(name)}
    </svg>
  );
}
