const plain = (digits: number) =>
  new Intl.NumberFormat('en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const formats = [plain(0), plain(1), plain(2), plain(3)];

/** Three significant figures, without switching notation. */
export function significant(value: number): string {
  const size = Math.abs(value);
  const digits = size >= 100 || size < 0.0005 ? 0 : size >= 10 ? 1 : size >= 1 ? 2 : 3;
  return (formats[digits] as Intl.NumberFormat).format(size < 0.0005 ? 0 : value);
}

export const fixed = (value: number, digits: 0 | 1 | 2) =>
  (formats[digits] as Intl.NumberFormat).format(value);

/** "4:1", "3.75:1". Decimals only where they say something. */
export const ratio = (value: number) =>
  value > 0 && value < 0.995 ? `1:${Number((1 / value).toFixed(2))}` : `${Number(value.toFixed(2))}:1`;

const plural = (value: string, unit: string) => `${value} ${value === '1' ? unit : `${unit}s`}`;
const short = (value: number) => String(Number(value.toPrecision(value >= 10 ? 2 : 3)));

/** A length of time in its most natural unit, in full words: "7.5 minutes". */
export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'forever';
  if (seconds < 59.5) return plural(short(seconds), 'second');
  if (seconds < 3570) return plural(short(seconds / 60), 'minute');
  if (seconds < 172800) return plural(short(seconds / 3600), 'hour');
  return plural(short(seconds / 86400), 'day');
}

/** The same, short enough to stand beside other numbers: ["7.5", "min"]. */
export function briefly(seconds: number): [value: string, unit: string] {
  if (!Number.isFinite(seconds)) return ['–', ''];
  if (seconds < 59.5) return [short(seconds), 's'];
  if (seconds < 3570) return [short(seconds / 60), 'min'];
  return [short(seconds / 3600), 'h'];
}

/** Torque with a prefix that keeps it readable, from the hammer of a tower clock to a wristwatch. */
export function torque(value: number): [value: string, unit: string] {
  const size = Math.abs(value);
  if (size === 0 || size >= 0.1) return [significant(value), 'N·m'];
  if (size >= 1e-4) return [significant(value * 1e3), 'mN·m'];
  if (size >= 1e-7) return [significant(value * 1e6), 'µN·m'];
  return [significant(value * 1e9), 'nN·m'];
}

/** "+4", "−12", "0" with a real minus sign. */
export const signed = (value: number) => {
  const whole = Math.round(value);
  return whole === 0
    ? '0'
    : `${whole > 0 ? '+' : '−'}${(formats[0] as Intl.NumberFormat).format(Math.abs(whole))}`;
};

/** How fast the machine runs, compared with the real one. */
export const paceName = (pace: number) =>
  pace === 1 ? 'Real speed' : pace > 1 ? `${pace}× faster` : `${Math.round(1 / pace)}× slower`;
