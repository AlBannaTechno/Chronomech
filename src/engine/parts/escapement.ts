import { addEscapement } from '../compose';
import type { Disc } from '../frame';
import { balanceRim, escapementPoints } from '../regulator';
import { fine } from './size';
import { type Field, type OnArbor, type SpecOf, TIMED } from './types';

export interface EscapementPart extends OnArbor {
  kind: 'escapement';
  type: 'lever' | 'deadbeat';
  teeth: number;
  /** To the tips of the escape wheel. */
  radius: number;
  width: number;
  /** From the escape wheel to the pivot of the lever, and from there to the balance, degrees. */
  direction: number;
  balanceDirection: number;
  /** Swings there and back each second. A pendulum has its length instead. */
  hz: number;
  balanceRadius: number;
  balanceAt: number;
  pendulum: number;
  bob: number;
}

const BEATS = [14400, 18000, 19800, 21600, 25200, 28800, 36000];

export const escapement: SpecOf<'escapement'> = {
  label: 'Escapement',
  tool: {
    label: 'Escapement',
    shelf: 'Timekeeping',
    kinds: [...TIMED, 'large'],
    usual: TIMED,
    icon: 'balance',
    text: 'Lets the train go one tooth at a time, in step with the balance or pendulum',
    words: 'balance wheel lever pendulum anchor pallet regulator tick',
  },
  add: addEscapement,
  numbers: {
    teeth: [3, 200],
    radius: [1e-3, 1e5],
    width: [1e-4, 1e5],
    hz: [1e-3, 1e3],
    pendulum: [1e-3, 1e6],
    direction: [-1e5, 1e5],
    balanceDirection: [-1e5, 1e5],
    balanceAt: [-1e6, 1e6],
    balanceRadius: [1e-3, 1e5],
    bob: [1e-3, 1e5],
  },
  choices: () => ({ type: ['lever', 'deadbeat'] }),
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  discs: (p, at) => {
    const wheel: Disc = {
      ...{ partId: p.id, staffId: p.arborId, gear: false, x: at.x, y: at.y, radius: p.radius },
      ...{ low: p.at - p.width / 2, high: p.at + p.width / 2 },
    };
    if (p.type !== 'lever') return [wheel];
    const { balance } = escapementPoints(p);
    const rim = balanceRim(p.balanceRadius).height / 2;
    return [
      wheel,
      {
        ...{ partId: p.id, staffId: `${p.id}/balance`, gear: false },
        ...{ x: at.x + balance.x, y: at.y + balance.y, radius: p.balanceRadius * 1.04 },
        ...{ low: p.balanceAt - rim, high: p.balanceAt + rim },
      },
    ];
  },
  fields: (p, design) => {
    const size = { type: 'number' as const, ...fine(design) };
    const beats = Math.round(p.hz * 7200);
    const wheel: Field<EscapementPart>[] = [
      {
        type: 'number',
        ...{ label: 'Escape wheel teeth', value: p.teeth, whole: true, buttons: true },
        ...{ min: 10, max: 40, to: (teeth: number) => ({ teeth }) },
      },
      { ...size, label: 'Escape wheel radius', value: p.radius, to: (radius: number) => ({ radius }) },
    ];
    if (p.type === 'deadbeat')
      return [
        ...wheel,
        {
          type: 'number',
          ...{ label: 'Pendulum length', value: p.pendulum, unit: 'mm', min: 20, step: 1 },
          to: (pendulum) => ({ pendulum }),
        },
        { ...size, label: 'Bob radius', value: p.bob, to: (bob: number) => ({ bob }) },
      ];
    return [
      ...wheel,
      {
        type: 'choice',
        ...{ label: 'Beats per hour', value: beats },
        options: (BEATS.includes(beats) ? BEATS : [...BEATS, beats]).map((b) => ({
          ...{ value: b, label: b.toLocaleString('en') },
        })),
        to: (b) => ({ hz: Number(b) / 7200 }),
      },
      {
        ...size,
        ...{
          label: 'Balance radius',
          value: p.balanceRadius,
          to: (balanceRadius: number) => ({ balanceRadius }),
        },
      },
      {
        type: 'number',
        ...{ label: 'Balance height', value: p.balanceAt, unit: 'mm', step: size.step },
        to: (balanceAt) => ({ balanceAt }),
      },
      {
        type: 'number',
        ...{ label: 'Direction to the lever', value: p.direction, unit: '°', step: 5 },
        to: (direction) => ({ direction }),
      },
      {
        type: 'number',
        ...{ label: 'Direction to the balance', value: p.balanceDirection, unit: '°' },
        ...{ step: 5, to: (balanceDirection: number) => ({ balanceDirection }) },
      },
    ];
  },
};
