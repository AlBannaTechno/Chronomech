import { useEffect, useMemo, useRef, useState } from 'react';
import { fileName } from '../engine/files/file';
import { analyse } from '../state/analysis';
import { deliver, show } from '../state/files';
import { loopOf } from '../state/loop';
import { PACES, useStore } from '../state/store';
import { even, preview, record, SHAPES, type Shape, type Video, type Wish } from '../state/video';
import { FileFrame } from './FileFrame';
import { paceName } from './format';

const LENGTHS = [5, 10, 20];
/** A loop that is shorter than this goes around several times. */
const SHORT = 4;
const LONGEST = 20;

type Doing =
  | { step: 'choose'; problem?: string }
  | { step: 'film'; share: number }
  | { step: 'done'; video: Video; url: string; wish: Wish };

/** Shrinks a picture of the film onto the small canvas on the page. */
function draw(onto: HTMLCanvasElement | null, from: HTMLCanvasElement) {
  if (!onto) return;
  const small = Math.min(1, 960 / Math.max(from.width, from.height));
  const [width, height] = [Math.round(from.width * small), Math.round(from.height * small)];
  if (onto.width !== width || onto.height !== height) Object.assign(onto, { width, height });
  onto.getContext('2d')?.drawImage(from, 0, 0, width, height);
}

const seconds = (v: number) => `${Number(v.toFixed(1))} s`;

/** Makes a video of the 3D model. What the picture shows is the first moment of it. */
export function VideoWindow() {
  const { design, pace, set } = useStore();
  const { train } = analyse(design);
  const still = !train.root || train.conflicts.length > 0;
  const loop = useMemo(() => {
    const once = still ? null : loopOf(design, pace, LONGEST);
    return once === null ? null : once * Math.max(1, Math.ceil(SHORT / once));
  }, [design, pace, still]);
  /** Zero stands for the loop. */
  const [chosen, setChosen] = useState<number | null>(null);
  const [shape, setShape] = useState<Shape>('wide');
  const [turning, setTurning] = useState(true);
  const [rate, setRate] = useState<30 | 60>(30);
  const [doing, setDoing] = useState<Doing>({ step: 'choose' });
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController | null>(null);

  const length = chosen ?? (loop === null ? 5 : 0);
  const looping = length === 0 && loop !== null;
  const wish = useMemo<Wish>(
    () => ({ shape, turning, rate, pace, loop: looping, length: looping ? (loop as number) : length || 5 }),
    [shape, turning, rate, pace, looping, loop, length],
  );
  const choosing = doing.step === 'choose';

  // The first picture, as soon as the 3D view can give it.
  useEffect(() => {
    if (!choosing) return;
    let current = true;
    let timer = 0;
    const attempt = (tries: number) =>
      preview(wish, (from) => current && draw(canvas.current, from)).then(
        () => current && setReady(true),
        () => {
          if (current && tries > 0) timer = window.setTimeout(attempt, 400, tries - 1);
        },
      );
    void attempt(50);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [wish, choosing]);

  // Leaving the window in any way ends the film.
  useEffect(() => () => stop.current?.abort(), []);
  const url = doing.step === 'done' ? doing.url : null;
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);

  const start = async () => {
    const halt = new AbortController();
    stop.current = halt;
    setDoing({ step: 'film', share: 0 });
    let shown = 0;
    try {
      const video = await record(
        design,
        wish,
        (from, share) => {
          draw(canvas.current, from);
          if (share - shown < 0.005 && share < 1) return;
          shown = share;
          setDoing({ step: 'film', share });
        },
        halt.signal,
      );
      if (halt.signal.aborted) return;
      if (video) setDoing({ step: 'done', video, url: URL.createObjectURL(video.blob), wish });
    } catch (error) {
      console.error(error);
      if (!halt.signal.aborted)
        setDoing({
          step: 'choose',
          problem: 'The video could not be made here. Try another size, or a newer Chrome, Edge or Safari.',
        });
    }
  };
  const cancel = () => {
    stop.current?.abort();
    setDoing({ step: 'choose' });
  };

  return (
    <FileFrame title="Make a video">
      <div className="filming scroll">
        <div className="film-stage">
          {doing.step === 'done' ? (
            <Preview url={doing.url} />
          ) : (
            <canvas ref={canvas} aria-label="The first moment of the video" data-ready={ready} />
          )}
        </div>
        <div className="film-side">
          {doing.step === 'film' ? (
            <section aria-label="Progress">
              <h2>Filming, {Math.floor(doing.share * 100)}%</h2>
              <progress value={doing.share} max={1} />
              <p className="none">
                {even()
                  ? 'Every picture is worked out by itself, so the video runs evenly on any computer.'
                  : 'This browser films as it happens, so a slow computer leaves pictures out. Chrome, Edge and Safari do it picture by picture.'}{' '}
                Keep this page in front until it is done.
              </p>
              <button type="button" className="act" onClick={cancel}>
                Cancel
              </button>
            </section>
          ) : doing.step === 'done' ? (
            <section aria-label="Your video">
              <h2>Your video</h2>
              <p className="none">
                {seconds(doing.wish.length)}, {SHAPES[doing.wish.shape].width} by{' '}
                {SHAPES[doing.wish.shape].height} dots, {(doing.video.blob.size / 1e6).toFixed(1)} MB.
                {doing.wish.loop && ' Its end goes over into its start, so it can play on and on.'}
              </p>
              <button
                type="button"
                className="main"
                onClick={() =>
                  void deliver(
                    `${fileName(design.name)}.${doing.video.ending}`,
                    doing.video.blob,
                    doing.video.type,
                  )
                }
              >
                Save the video
              </button>
              <button type="button" className="act" onClick={() => setDoing({ step: 'choose' })}>
                Make another one
              </button>
              <button type="button" className="act" onClick={() => show('files')}>
                Other ways to share
              </button>
            </section>
          ) : (
            <section aria-label="What to film">
              {doing.problem && (
                <p className="film-problem" role="alert">
                  {doing.problem}
                </p>
              )}
              {still && (
                <p className="none">
                  {train.root ? 'The gears lock each other' : 'Nothing drives this design yet'}, so it stands
                  still in the video. The camera can still go around it.
                </p>
              )}
              <Pick
                label="Shape"
                value={shape}
                options={(Object.keys(SHAPES) as Shape[]).map((s) => [s, SHAPES[s].label, SHAPES[s].text])}
                onPick={setShape}
              />
              <Pick
                label="Length"
                value={looping ? 0 : wish.length}
                options={[
                  ...(loop === null
                    ? []
                    : [[0, `One loop, ${seconds(loop)}`, 'It ends where it began, and can play on and on']]),
                  ...LENGTHS.map((n) => [n, `${n} s`]),
                ].map(([v, name, text]) => [v as number, name as string, text as string | undefined])}
                onPick={setChosen}
              />
              <Pick
                label="Camera"
                value={turning ? 'turn' : 'still'}
                options={[
                  ['turn', 'Slow turn', 'It goes slowly around the machine'],
                  ['still', 'As it is', 'It stays where you left the 3D view'],
                ]}
                onPick={(v) => setTurning(v === 'turn')}
              />
              <details className="more-ways">
                <summary>More</summary>
                <Pick
                  label="Pictures a second"
                  value={rate}
                  options={[
                    [30, '30'],
                    [60, '60', 'Smoother, and it takes twice as long to make'],
                  ]}
                  onPick={setRate}
                />
                {!still && (
                  <label>
                    <span>Speed of the machine</span>
                    <select value={pace} onChange={(e) => set({ pace: Number(e.target.value) })}>
                      {(design.parts.some((p) => p.kind === 'motor') ? PACES.motor : PACES.clock).map((p) => (
                        <option key={p} value={p}>
                          {paceName(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </details>
              <button type="button" className="main" disabled={!ready} onClick={() => void start()}>
                {ready ? 'Make the video' : 'Preparing the 3D view…'}
              </button>
              <p className="none">
                Cuts, colours and a clear or hidden frame are filmed as you set them in the 3D view.
              </p>
            </section>
          )}
        </div>
      </div>
    </FileFrame>
  );
}

/** The finished video. Some pages may not play it, although it is there to be saved. */
function Preview({ url }: { url: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return <p className="none">This page may not play videos. Save it to watch it.</p>;
  return <video src={url} controls autoPlay loop muted playsInline onError={() => setBad(true)} />;
}

/** A few choices side by side. */
function Pick<V extends string | number>(props: {
  label: string;
  value: V;
  options: [value: V, name: string, text?: string | undefined][];
  onPick: (value: V) => void;
}) {
  return (
    <fieldset>
      <legend>{props.label}</legend>
      <div className="segments">
        {props.options.map(([value, name, text]) => (
          <button
            type="button"
            key={value}
            aria-pressed={props.value === value}
            title={text}
            onClick={() => props.onPick(value)}
          >
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
