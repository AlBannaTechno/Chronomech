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
export const ratio = (value: number) => `${Number(value.toFixed(2))}:1`;
