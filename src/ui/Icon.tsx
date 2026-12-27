import type { ReactNode } from 'react';
import type { Part } from '../engine/design';
import { DRAWINGS as PARTS } from './parts';

/** Line drawings on a 24 unit grid, all with the same stroke. */
const DRAWINGS = {
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
  film: (
    <>
      <path d="M4.2 9.5A8.3 8.3 0 1 1 3.7 13M3.6 4.8l.6 4.7 4.6-.7" />
      <path d="M10 8.8v6.4l5.2-3.2z" fill="currentColor" />
    </>
  ),
  cube: <path d="m12 3.5 7.5 4.25v8.5L12 20.5l-7.5-4.25v-8.5zM4.5 7.75 12 12l7.5-4.25M12 12v8.5" />,
  previous: <path d="M15.5 6 9 12l6.5 6" />,
  next: <path d="M8.5 6 15 12l-6.5 6" />,
  first: <path d="M17.5 6 11 12l6.5 6M6.5 6v12" />,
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
  fold: <path d="M19 5v14M14.5 7.5 10 12l4.5 4.5M5 12h5" />,
  unfold: <path d="M5 5v14M9.5 7.5 14 12l-4.5 4.5M14 12h5" />,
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
  dots: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={2.6} strokeLinecap="round" />,
  plus: <path d="M12 5v14M5 12h14" />,
  file: <path d="M6 3.5h7.5L18.5 8.5v12H6zM13.5 3.5v5h5" />,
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
  frame: (
    <>
      <path d="M7.3 6.9 11 11.2M13.6 12.2l4-3.7M11.4 14l-1.2 3.4M13.4 14.2l3.4 2.6" />
      <circle cx="5.9" cy="5.4" r="2" />
      <circle cx="12.2" cy="12.6" r="2" />
      <circle cx="18.9" cy="7.3" r="1.7" />
      <circle cx="9.6" cy="19" r="1.7" />
      <circle cx="18.2" cy="17.9" r="1.7" />
    </>
  ),
  base: (
    <>
      <rect x="3" y="17.5" width="18" height="3" rx=".8" />
      <path d="M8 17.5V9.6M16 17.5V9.6" />
      <rect x="5" y="4" width="14" height="5.6" rx="1" />
    </>
  ),
  case: (
    <>
      <circle cx="12" cy="14" r="7.5" />
      <circle cx="12" cy="14" r="5.2" />
      <path d="M10.8 6.4V4.2h2.4v2.2" />
      <path d="M9.6 4.4a2.6 2.6 0 1 1 4.8 0" />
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
  centre: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5v6M12 15.5v6M2.5 12h6M15.5 12h6" />
    </>
  ),
  cut: <path d="M4 18.5V9l8-4 8 4v9.5zM12 5v13.5M14.5 18l5-5M12.5 15.5l6.5-6.5" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  word: (
    <path d="M12 6.5C10 5 7 4.7 4 5v13c3-.3 6 0 8 1.5M12 6.5C14 5 17 4.7 20 5v13c-3-.3-6 0-8 1.5M12 6.5v13" />
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  library: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
      <path d="M16.75 4v6.5M13.5 7.25H20" />
    </>
  ),
  finder: (
    <>
      <circle cx="7" cy="9" r="4" />
      <circle cx="16.5" cy="9" r="5.5" />
      <path d="M4 19.5h7M13 18h7M13 21h7" />
    </>
  ),
  graph: <path d="M4 4v16h16M7 16l4-5 3 2.5L19.5 7" />,
  // Parts of machines.
  belt: (
    <>
      <circle cx="7" cy="14.5" r="2.2" />
      <circle cx="16.5" cy="9.5" r="3.4" />
      <path d="M5.4 11.2 13.7 4.4a5.8 5.8 0 1 1 4.3 10.7L7.8 18.6a4.2 4.2 0 0 1-2.4-7.4z" />
    </>
  ),
  chain: (
    <>
      <circle cx="6.5" cy="12" r="3" />
      <circle cx="17" cy="12" r="4.4" />
      <path d="M6.5 7.4 17 6M6.5 16.6 17 18" strokeDasharray="2.6 1.8" strokeWidth="2.6" />
    </>
  ),
  rack: (
    <>
      <circle cx="12" cy="8.5" r="5" />
      <circle cx="12" cy="8.5" r="1.2" />
      <path d="M2.5 20.5h19v-3h-2l-1-2.5h-2l-1 2.5h-2l-1-2.5h-2l-1 2.5h-2l-1-2.5h-2l-1 2.5h-1z" />
    </>
  ),
  loose: (
    <>
      <circle cx="12" cy="12" r="8.2" strokeDasharray="2.58 2.58" strokeWidth="2.4" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r="1.8" />
    </>
  ),
  shifter: (
    <>
      <path d="M2.5 12h19M4 6h3v12H4zM17 6h3v12h-3zM10 7.5h4v9h-4z" />
      <path d="M12 7.5V3M9.5 3h5" />
    </>
  ),
  clutch: (
    <>
      <path d="M2.5 12H9M15 12h6.5M9 5v14M15 5v14" />
      <path d="M11 6.5v11M13 6.5v11" strokeWidth="2.2" />
    </>
  ),
  freewheel: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3" />
      <path d="m9.5 10-3-2.5M14.9 11l3-2M12.6 15l.5 4.2" />
    </>
  ),
  coupling: <path d="M2.5 12H7M17 12h4.5M7 7h4v10H7zM13 7h4v10h-4zM11 9.5h2M11 14.5h2" />,
  differential: (
    <>
      <path d="M2.5 12H7M17 12h4.5M7 8v8l3-2v-4zM17 8v8l-3-2v-4zM9 6.5h6L13.5 9h-3zM9 17.5h6L13.5 15h-3z" />
      <rect x="5" y="4" width="14" height="16" rx="2" strokeDasharray="3 2" />
    </>
  ),
  crank: (
    <>
      <circle cx="7" cy="16.5" r="3" />
      <path d="m9 14.3 6-6.8M15 7.5h5.5M20.5 5.8v3.4H16" />
    </>
  ),
  flywheel: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="6.4" />
      <circle cx="12" cy="12" r="1.8" />
      <path d="M12 5.6v4.6M12 13.8v4.6M5.6 12h4.6M13.8 12h4.6" />
    </>
  ),
  geneva: (
    <>
      <path d="M8.5 3.5A9 9 0 0 0 3.8 8.2 6 6 0 0 1 3.8 15.8a9 9 0 0 0 4.7 4.7 6 6 0 0 1 7 0 9 9 0 0 0 4.7-4.7 6 6 0 0 1 0-7.6 9 9 0 0 0-4.7-4.7 6 6 0 0 1-7 0z" />
      <path d="M12 4.5V9M12 15v4.5M4.5 12H9M15 12h4.5" />
    </>
  ),
  cam: (
    <>
      <path d="M12 9.5a5.8 5.8 0 0 0-5.2 8.3c2 3.9 7.7 4 10.1.4 1.6-2.4.5-4.3-.6-6-.9-1.4-2-2.7-4.3-2.7z" />
      <circle cx="11.6" cy="15.6" r="1.3" />
      <path d="M12 9.5v-7M9.5 5.5h5" />
    </>
  ),
  slider: (
    <>
      <circle cx="6.5" cy="14.5" r="4" />
      <path d="M8.5 11 16 8.5M14.5 6h6v5h-6zM12.5 4h9.5M12.5 13h9.5" />
    </>
  ),
  steam: (
    <>
      <path d="M3 5.5h9.5v7H3zM6.5 5.5v7M6.5 9h9" />
      <circle cx="17" cy="15" r="5" />
      <path d="M15.5 9 17 15" />
    </>
  ),
  waterwheel: (
    <>
      <circle cx="13" cy="13" r="7" />
      <circle cx="13" cy="13" r="3.8" />
      <path d="M13 6v3.2M13 16.8V20M6 13h3.2M16.8 13H20M8 8l2.3 2.3M15.7 15.7 18 18M18 8l-2.3 2.3M10.3 15.7 8 18" />
      <path d="M2.5 3.5H10" />
    </>
  ),
  sails: (
    <>
      <path d="m12 12 7.5-7.5M12 12l7.5 7.5M12 12l-7.5 7.5M12 12 4.5 4.5" />
      <path d="M14 10h3.7l2.5-2.7-.7-2.8M14 14v3.7l2.7 2.5 2.8-.7M10 14H6.3l-2.5 2.7.7 2.8M10 10V6.3L7.3 3.8l-2.8.7" />
    </>
  ),
  turbine: (
    <path d="M12 21.5V13M12 12c-1.6-2.5-1.7-6 0-9.5 1.5 3.5 1.5 7 0 9.5zM12 12c3 0 6 1.7 8.3 4.7-3.8-.3-6.8-2-8.3-4.7zM12 12c-3 0-6 1.7-8.3 4.7 3.8-.3 6.8-2 8.3-4.7z" />
  ),
  fan: (
    <>
      <circle cx="12" cy="12" r="1.6" />
      <path d="M12 10.4C9.5 8 10 3.5 14 3.5c3 0 2.5 4.5-.7 7.5M13.6 12c3.4-1.2 7 .8 5.9 4.5-1 2.7-5-.2-6.3-3.3M11 13.3c-.7 3.4-4.2 5.7-6.9 2.9-1.9-2.2 2.7-4.2 6.3-3.7" />
    </>
  ),
  winch: (
    <>
      <path d="M4 4v8M20 4v8M4 5.5h16M4 10.5h16M8 5.5v5M11 5.5v5M14 5.5v5" />
      <path d="M14 10.5V16M11.5 16h5v4.5h-5z" />
    </>
  ),
  // Parts of watches.
  crown: (
    <>
      <path d="M2.5 12H14M14 6.5h5.5v11H14z" />
      <path d="M14 9.3h5.5M14 12h5.5M14 14.7h5.5M8.5 9.5v5" />
    </>
  ),
  ratchet: (
    <>
      <circle cx="10" cy="13.5" r="4.6" />
      <circle cx="10" cy="13.5" r="6.8" strokeDasharray="2.140 2.140" strokeWidth="2.4" />
      <path d="M20.5 4 14.7 8.2" strokeWidth="2.4" />
    </>
  ),
  rotor: (
    <>
      <path d="M3 12a9 9 0 0 0 18 0h-3.5a5.5 5.5 0 0 1-11 0z" />
      <path d="M6.5 12h11" />
      <circle cx="12" cy="12" r="1.8" />
    </>
  ),
  date: (
    <>
      <circle cx="12" cy="12" r="9" />
      <rect x="13.5" y="9.2" width="6.2" height="5.6" rx=".6" />
      <path d="M16.2 10.8v2.4" />
      <circle cx="12" cy="12" r="6" strokeDasharray="1.5 2" />
    </>
  ),
  moon: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 7a5.5 5.5 0 1 0 2.7 7.6A4.6 4.6 0 0 1 14.5 7z" />
    </>
  ),
  tourbillon: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 3v4.8M4.2 16.5l4.2-2.4M19.8 16.5l-4.2-2.4" />
    </>
  ),
  reserve: (
    <>
      <path d="M4 17a9 9 0 1 1 16 0" />
      <path d="M12 13 16.5 8M6 11.2l1.6.7M12 6v1.7" />
      <circle cx="12" cy="13" r="1.3" />
    </>
  ),
  chronograph: (
    <>
      <circle cx="12" cy="13.5" r="8" />
      <path d="M12 13.5V7.8M12 5.5v-3M9.8 2.5h4.4M18.4 7.2l1.6-1.6" />
      <circle cx="12" cy="17.2" r="1.7" />
    </>
  ),
  alarm: (
    <>
      <circle cx="12" cy="13.5" r="7.2" />
      <path d="M12 9.5v4l2.6 1.8M6.6 18.8 5 21M17.4 18.8 19 21" />
      <path d="M3.6 8.2a3.2 3.2 0 0 1 4.6-4.4M20.4 8.2a3.2 3.2 0 0 0-4.6-4.4" />
    </>
  ),
  strike: (
    <>
      <path d="M4 16h13M5.5 16c.8-1.4.8-3 .8-5a4.2 4.2 0 0 1 8.4 0c0 2 0 3.6.8 5" />
      <path d="M10.5 6.8V4.6M9 18.8a1.6 1.6 0 0 0 3 0M21 5l-4.4 5.2" />
      <circle cx="16.6" cy="10.6" r="1.4" />
    </>
  ),
  repeater: (
    <>
      <path d="M12 3a9 9 0 1 0 9 9M12 6.4a5.6 5.6 0 1 0 5.6 5.6" />
      <path d="M12 12 17.4 5.6" />
      <circle cx="18.2" cy="4.7" r="1.5" />
    </>
  ),
  perpetual: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.8 7.4h5v3.2h-5zM13.2 7.4h5v3.2h-5zM9.8 16.2h4.4v3H9.8z" />
      <path d="M12 13.4v-1.8" />
    </>
  ),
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
