/** One compressed picture of a video, in the order in which they were made. */
export interface Shot {
  data: Uint8Array;
  /** Whether it can be shown without the ones before it. */
  key: boolean;
  /** Its place among the pictures as they are shown, when an encoder did not make them in that order. */
  place?: number;
}

export interface Reel {
  width: number;
  height: number;
  /** Pictures a second. */
  rate: number;
  shots: Shot[];
  /** Set for H.264: what the decoder has to know, as the encoder gave it (an AVCDecoderConfigurationRecord). */
  setup?: Uint8Array;
  /** For the other kinds, which need nothing more. */
  codec?: 'vp8' | 'vp9';
  /** How the colours were turned into brightness and tint. Players guess when it is missing. */
  colour?: Colour;
}

/** Numbers of the international standard for this (ITU-T H.273), and whether black is 0 or 16. */
export interface Colour {
  primaries: number;
  transfer: number;
  matrix: number;
  full: boolean;
}

type Piece = number[] | Uint8Array;
const sizeOf = (pieces: Piece[]) => pieces.reduce((sum, p) => sum + p.length, 0);

function joined(pieces: Piece[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(sizeOf(pieces));
  let at = 0;
  for (const p of pieces) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

const bytes = (value: number, count: number) =>
  Array.from({ length: count }, (_, i) => Math.floor(value / 256 ** (count - 1 - i)) & 0xff);
const two = (v: number) => bytes(v, 2);
const four = (v: number) => bytes(v, 4);
const letters = (text: string) => [...text].map((c) => c.charCodeAt(0));

// ---------------------------------------------------------------- MP4, for H.264

const box = (name: string, ...pieces: Piece[]): Uint8Array =>
  joined([four(sizeOf(pieces) + 8), letters(name), ...pieces]);
/** A box with a version and flags. */
const full = (name: string, flags: number, ...pieces: Piece[]) => box(name, four(flags), ...pieces);

const ONE = four(0x10000);
/** Neither turned nor moved. */
const UPRIGHT = [ONE, four(0), four(0), four(0), ONE, four(0), four(0), four(0), four(0x40000000)].flat();
/** Parts of a second that times are counted in. Each picture takes a whole number of them. */
const TICKS = 600;

/** An MP4 file. What a player has to know comes first, so that it can start before the whole file is there. */
export function toMp4({ width, height, rate, shots, setup, colour }: Reel): Uint8Array<ArrayBuffer> {
  if (!setup) throw new Error('An MP4 needs the setup of its decoder');
  const clock = TICKS * rate;
  const length = TICKS * shots.length;
  const zeros = (n: number) => new Array<number>(n).fill(0);
  const keys = shots.flatMap((s, i) => (s.key ? [i + 1] : []));
  const mixed = shots.some((s, i) => (s.place ?? i) !== i);

  const picture = box(
    'avc1',
    [...zeros(6), 0, 1, ...zeros(16), ...two(width), ...two(height)],
    // 72 dots an inch, one picture in each sample, no name, 24 bits of colour.
    [...four(0x480000), ...four(0x480000), ...zeros(4), 0, 1, ...zeros(32), 0, 24, 0xff, 0xff],
    box('avcC', setup),
    ...(colour
      ? [
          box('colr', letters('nclx'), [colour.primaries, colour.transfer, colour.matrix].flatMap(two), [
            colour.full ? 0x80 : 0,
          ]),
        ]
      : []),
  );
  const index = (start: number) =>
    box(
      'moov',
      full('mvhd', 0, [...zeros(8), ...four(clock), ...four(length)], ONE, [1, 0, ...zeros(10)], UPRIGHT, [
        ...zeros(24),
        ...four(2),
      ]),
      box(
        'trak',
        full(
          'tkhd',
          3,
          [...zeros(8), ...four(1), ...zeros(4), ...four(length), ...zeros(16)],
          UPRIGHT,
          four(width * 0x10000),
          four(height * 0x10000),
        ),
        box(
          'mdia',
          // The language is not said, which is written "und".
          full('mdhd', 0, [...zeros(8), ...four(clock), ...four(length), 0x55, 0xc4, 0, 0]),
          full('hdlr', 0, zeros(4), letters('vide'), zeros(12), letters('Video'), [0]),
          box(
            'minf',
            full('vmhd', 1, zeros(8)),
            box('dinf', full('dref', 0, four(1), full('url ', 1))),
            box(
              'stbl',
              full('stsd', 0, four(1), picture),
              full('stts', 0, four(1), four(shots.length), four(TICKS)),
              ...(mixed
                ? [
                    full(
                      'ctts',
                      0x1000000,
                      four(shots.length),
                      shots.flatMap((s, i) => [...four(1), ...four(((s.place ?? i) - i) * TICKS)]),
                    ),
                  ]
                : []),
              full('stss', 0, four(keys.length), keys.flatMap(four)),
              // All pictures lie behind each other in one piece.
              full('stsc', 0, four(1), four(1), four(shots.length), four(1)),
              full(
                'stsz',
                0,
                four(0),
                four(shots.length),
                shots.flatMap((s) => four(s.data.length)),
              ),
              full('stco', 0, four(1), four(start)),
            ),
          ),
        ),
      ),
    );
  const type = box('ftyp', letters('isom'), four(0x200), letters('isomiso2avc1mp41'));
  // The index says where the pictures begin, which depends on how long the index is.
  const start = type.length + index(0).length + 8;
  const film = shots.map((s) => s.data);
  return joined([type, index(start), four(sizeOf(film) + 8), letters('mdat'), ...film]);
}

// ---------------------------------------------------------------- WebM, for VP8 and VP9

/** An element: its id, how long it is, and what is in it. Lengths always take eight bytes. */
const element = (id: number, ...pieces: Piece[]): Uint8Array =>
  joined([
    bytes(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1),
    [1, ...bytes(sizeOf(pieces), 7)],
    ...pieces,
  ]);
const count = (id: number, value: number, size = 4) => element(id, bytes(value, size));
const text = (id: number, value: string) => element(id, letters(value));
const real = (id: number, value: number) => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return element(id, new Uint8Array(view.buffer));
};

/** A WebM file, with a list of the places that a player can jump to. */
export function toWebm({ width, height, rate, shots, codec = 'vp9', colour }: Reel): Uint8Array<ArrayBuffer> {
  const at = (i: number) => Math.round((i * 1000) / rate);
  // Each cluster starts with a picture that stands by itself.
  const starts = shots.flatMap((s, i) => (s.key || i === 0 ? [i] : []));
  const clusters = starts.map((first, n) => {
    const own = shots.slice(first, starts[n + 1]);
    const blocks = own.map((s, i) =>
      element(0xa3, [0x81, ...two(at(first + i) - at(first)), s.key ? 0x80 : 0], s.data),
    );
    return element(0x1f43b675, count(0xe7, at(first)), ...blocks);
  });
  const head = element(
    0x1a45dfa3,
    ...[count(0x4286, 1), count(0x42f7, 1), count(0x42f2, 4), count(0x42f3, 8)],
    ...[text(0x4282, 'webm'), count(0x4287, 4), count(0x4285, 2)],
  );
  const info = element(
    0x1549a966,
    count(0x2ad7b1, 1_000_000),
    real(0x4489, (shots.length * 1000) / rate),
    ...[text(0x4d80, 'Chronomech'), text(0x5741, 'Chronomech')],
  );
  const tint = colour
    ? [
        element(
          0x55b0,
          ...[count(0x55b1, colour.matrix), count(0x55b9, colour.full ? 2 : 1)],
          ...[count(0x55ba, colour.transfer), count(0x55bb, colour.primaries)],
        ),
      ]
    : [];
  const tracks = element(
    0x1654ae6b,
    element(
      0xae,
      ...[count(0xd7, 1), count(0x73c5, 1), count(0x9c, 0), count(0x83, 1)],
      ...[text(0x86, codec === 'vp9' ? 'V_VP9' : 'V_VP8'), count(0x23e383, Math.round(1e9 / rate))],
      element(0xe0, count(0xb0, width), count(0xba, height), ...tint),
    ),
  );
  const cues = (places: number[]) =>
    element(
      0x1c53bb6b,
      ...starts.map((i, n) =>
        element(0xbb, count(0xb3, at(i)), element(0xb7, count(0xf7, 1), count(0xf1, places[n] as number, 8))),
      ),
    );
  // Places count from the start of what is in the segment.
  let place = info.length + tracks.length + cues(starts).length;
  const places = clusters.map((c) => {
    place += c.length;
    return place - c.length;
  });
  return joined([head, element(0x18538067, info, tracks, cues(places), ...clusters)]);
}
