export const TAU = Math.PI * 2;
export const STEEL = '#c2beb8';
export const BLUED = '#58788f';
export const GOLD = '#d2a777';
export const GARNET = '#8a3a33';
/** Painted cast iron, and what rubs against it. */
export const CAST = '#a0978d';
export const LINING = '#7d4c3e';
/** Cast iron as it comes, oak, sailcloth, millstone, and calm water. */
export const IRON = '#8d867e';
export const OAK = '#a88d6d';
export const OAK_DARK = '#8c7355';
/** Paint of a locomotive: its wheels and beams, its boiler, and the hot end of that. */
export const RED = '#8a655a';
export const SAGE = '#8e9388';
export const SOOT = '#77716a';
/** Sanded and waxed, for a base. */
export const PALE_OAK = '#d1c7b7';
export const CLOTH = '#ece2d0';
export const STONES = '#b5a999';
export const WATER = '#a6b2ae';
/** Balls of a planetarium, as they are painted: each close to its planet, and all of them calm. */
export const SKY = {
  ...{ sun: '#d9ad6c', mercury: '#a89c8d', venus: '#dcc7a0', earth: '#74858f', mars: '#a27561' },
  ...{ jupiter: '#cfb08c', saturn: '#d8c094', other: '#b7aa9a', moon: '#dbd6cd', ring: '#c2a77f' },
} as const;
