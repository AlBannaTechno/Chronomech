/** Checksum that a zip archive keeps for each file. */
function crc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * One file in a zip archive, not compressed. Some places take only certain kinds of files, and an archive is
 * one of them.
 */
export function zipped(name: string, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const label = new TextEncoder().encode(name);
  const [check, size] = [crc(bytes), bytes.length];
  // Version, names in UTF-8, stored as it is, and the first day that a zip can name.
  const shared = [
    ...[20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0],
    ...[check, size, size].flatMap((v) => [v, v >>> 8, v >>> 16, v >>> 24]),
    ...[label.length, label.length >>> 8, 0, 0],
  ];
  const local = [0x50, 0x4b, 3, 4, ...shared];
  const central = [0x50, 0x4b, 1, 2, 20, 0, ...shared, ...new Array(14).fill(0)];
  const start = local.length + label.length + size;
  const long = central.length + label.length;
  const four = (v: number) => [v, v >>> 8, v >>> 16, v >>> 24];
  const end = [0x50, 0x4b, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, ...four(long), ...four(start), 0, 0];
  const all = new Uint8Array(start + long + end.length);
  let at = 0;
  for (const piece of [local, label, bytes, central, label, end]) {
    all.set(piece, at);
    at += piece.length;
  }
  return all;
}
