import type { Maker } from '../maker';
import { movement } from './watches';

export function chronographWatch(): Maker {
  const { m, barrel, fourth } = movement('Chronograph watch', [32, 328, 250], { teeth: 80, module: 0.09 });
  m.chapter(
    'Crown and stopwatch',
    'The crown winds the spring and sets the hands. The stopwatch sits over the wheels and has two buttons at the side.',
  );
  m.tool('crown', ...m.at(barrel));
  m.free();
  m.tool('chronograph', ...m.at(fourth));
  return m;
}

/** Without a seconds hand, because the discs of the calendar need all the room behind the dial. */
export function calendarWatch(): Maker {
  const { m, barrel } = movement(
    'Perpetual calendar watch',
    [302, 231, 170],
    { teeth: 96, module: 0.08, beats: 21600, torque: 7 },
    false,
  );
  m.chapter(
    'The calendar',
    'It knows the length of every month and every leap year. Worn on the arm it never stops, because the rotor winds it.',
  );
  m.set(m.tool('perpetual', 0, 0), { 'Set to year': 2028, 'Set to month': 2, 'Set to day': 28 });
  m.tool('crown', ...m.at(barrel));
  m.free();
  m.tool('rotor', 0, 0);
  return m;
}
