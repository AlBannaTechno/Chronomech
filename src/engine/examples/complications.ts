import type { Design } from '../design';
import { shelfClock, wallClock } from './clocks';
import { Drawing } from './drawing';
import { movement } from './watches';

/** Watches and clocks that do more than show the time. */

export function chronographWatch(): Design {
  const { d, barrel, fourth } = movement(
    'Chronograph watch',
    { barrel: 125, way: [32, 328, 250] },
    { wheel: 80, beats: 18000, torque: 0.006 },
  );
  d.part('crown', barrel);
  d.part('chronograph', fourth);
  return d.design;
}

/** Without a seconds hand, because the discs of the calendar need all the room behind the dial. */
export function calendarWatch(): Design {
  const { d, centre, barrel, pipe } = movement(
    'Perpetual calendar watch',
    { barrel: 125, way: [302, 231, 170] },
    { wheel: 96, beats: 21600, torque: 0.007 },
    false,
  );
  d.part('perpetual', pipe, undefined, { year: 2028, month: 2, day: 28 });
  d.part('crown', barrel);
  // Worn, it never stops, so that the calendar is never lost.
  d.part('rotor', centre);
  return d.design;
}

export function chimingClock(): Design {
  const d = new Drawing('clock', 'Chiming wall clock');
  d.design = { ...wallClock(), name: d.design.name };
  d.part('strike', d.idOf('Hour pipe'), undefined, { quarters: 'melody' });
  return d.design;
}

export function alarmClock(): Design {
  const d = shelfClock('Alarm clock');
  d.part('alarm', d.idOf('Hour pipe'), undefined, { hour: 10, minute: 30 });
  return d.design;
}
