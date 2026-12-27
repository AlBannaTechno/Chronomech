import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type Design, isGear } from '../engine/design';
import { boreOf } from '../engine/face';
import { placed, toSvg } from '../engine/files/drawing';
import { toDxf } from '../engine/files/dxf';
import { EXTENSION, fileName, toFile } from '../engine/files/file';
import { partsList, plain, toCsv } from '../engine/files/parts';
import { gearMarks, isFlat, planMarks, plateMarks } from '../engine/files/plan';
import { weighed } from '../engine/files/sheet';
import { outlineOf } from '../engine/openframe';
import { analyse } from '../state/analysis';
import {
  camera,
  chooseFile,
  deliver,
  openFile,
  prepareDownloads,
  show,
  tell,
  useFiles,
} from '../state/files';
import { copyLink, copyText, LOCKED, linkTo } from '../state/share';
import { pack } from '../state/steps';
import { useStore } from '../state/store';
import { FileFrame } from './FileFrame';
import { Icon } from './Icon';
import { OpenWindow, pasted } from './Open';
import { Sheet } from './Sheet';
import { VideoWindow } from './Video';
import './share.css';

/** Lines of a drawing at real size, mm. A watch needs finer ones than a gearbox. */
const LINES = { watch: 0.03, clock: 0.12, machine: 0.15, large: 2 } as const;

/** The file holds every step as well, so that it can be played wherever it is opened. */
export function saveDesignFile(design: Design) {
  const { design: open, past, future } = useStore.getState();
  const steps = design === open && past.length + future.length > 0;
  const text = toFile(design, 2, steps ? pack({ past, future }, design, false) : undefined);
  return deliver(`${fileName(design.name)}${EXTENSION}`, text, 'application/json');
}

function saveDxf(design: Design, what: string, flipped: boolean) {
  const { train, staffs } = analyse(design);
  const pen = { weight: LINES[design.kind], filled: false };
  const gear = design.parts.filter(isFlat).find((g) => g.id === what);
  const plate = design.plates.find((p) => p.id === what);
  const marks = gear
    ? gearMarks(gear, boreOf(design, gear.arborId), { x: 0, y: 0 }, 0, pen)
    : plate
      ? plateMarks(plate, staffs, pen, 'solid', outlineOf(design, plate))
      : placed(planMarks(design, train, pen, flipped), { x: 0, y: 0, scale: 1, mirror: flipped });
  const name = [design.name, (gear ?? plate)?.name].filter(Boolean).join(', ');
  return deliver(`${fileName(name)}.dxf`, toDxf(marks), 'application/dxf');
}

function saveSvg(design: Design, flipped: boolean) {
  const { train } = analyse(design);
  const pen = { weight: LINES[design.kind], filled: false };
  const marks = placed(planMarks(design, train, pen, flipped), { x: 0, y: 0, scale: 1, mirror: flipped });
  return deliver(`${fileName(design.name)}.svg`, toSvg(marks, design.name), 'image/svg+xml');
}

async function saveStl(design: Design, what: string) {
  const { designSolid, gearSolid, plateSolid, toStl } = await import('../scene/print');
  const { train, staffs } = analyse(design);
  const gear = design.parts.filter(isGear).find((g) => g.id === what);
  const plate = design.plates.find((p) => p.id === what);
  const solid = gear
    ? gearSolid(gear, boreOf(design, gear.arborId))
    : plate
      ? plateSolid(plate, staffs, outlineOf(design, plate))
      : designSolid(design, train);
  const name = [design.name, (gear ?? plate)?.name].filter(Boolean).join(', ');
  return deliver(`${fileName(name)}.stl`, toStl(solid, name), 'model/stl');
}

async function savePicture(design: Design) {
  const picture = await camera.take?.().catch(() => null);
  if (!picture) return tell('There is no picture, because the 3D view is not running.', true);
  return deliver(`${fileName(design.name)}.png`, picture, 'image/png');
}

/** Everything about files that can show above the rest of the app, and the keys that lead there. */
export function Files() {
  const { window: open, notice, shown } = useFiles();
  const [over, setOver] = useState(false);

  useEffect(() => {
    prepareDownloads();
    const cleanup = new AbortController();
    const { signal } = cleanup;
    // Before the drawing hears of it, so that no key changes a design behind a window.
    window.addEventListener('keydown', onKey, { signal, capture: true });
    const carries = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    window.addEventListener(
      'dragover',
      (e) => {
        if (!carries(e)) return;
        e.preventDefault();
        setOver(true);
      },
      { signal },
    );
    window.addEventListener('dragleave', (e) => e.relatedTarget === null && setOver(false), { signal });
    window.addEventListener(
      'drop',
      (e) => {
        setOver(false);
        if (!carries(e)) return;
        e.preventDefault();
        const file = e.dataTransfer?.files[0];
        if (file) void openFile(file);
      },
      { signal },
    );
    window.addEventListener('paste', pasted, { signal });
    return () => cleanup.abort();
  }, []);

  return (
    <>
      {open === 'files' && <Choices />}
      {open === 'parts' && <PartsList />}
      {open === 'sheet' && <Sheet />}
      {open === 'video' && <VideoWindow />}
      {open === 'open' && <OpenWindow />}
      {shown && <ByHand key={shown.name} {...shown} />}
      {over && (
        <div className="drop">
          <p>Drop the design to open it</p>
        </div>
      )}
      {notice && (
        <p className="toast" role="status" data-bad={notice.bad}>
          <Icon name={notice.bad ? 'alert' : 'check'} />
          <span>{notice.text}</span>
          <button
            type="button"
            className="round"
            aria-label="Close this message"
            onClick={() => useFiles.setState({ notice: null })}
          >
            <Icon name="close" />
          </button>
        </p>
      )}
    </>
  );
}

function onKey(e: KeyboardEvent) {
  const { window: open, shown } = useFiles.getState();
  const { start, design } = useStore.getState();
  const command = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
  const action = command
    ? {
        KeyO: chooseFile,
        ...(start
          ? {}
          : {
              KeyS: () => void saveDesignFile(design),
              KeyE: () => show('files'),
              KeyP: () => show('sheet'),
            }),
      }[e.code]
    : undefined;
  if (action) {
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) action();
  } else if (open || shown) {
    if (e.code === 'Escape') {
      if (shown) useFiles.setState({ shown: null });
      else show(null);
    }
    // Behind the window there is nothing to select.
    else if (command && e.code === 'KeyA' && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault();
    e.stopPropagation();
  }
}

function Choices() {
  const { design, flipped } = useStore();
  const [flat, setFlat] = useState('');
  const [solid, setSolid] = useState('');
  const gears = design.parts.filter(isGear);
  return (
    <FileFrame title="Files">
      <div className="scroll">
        <div className="choices">
          <h2>Share</h2>
          <ShareList design={design} />
          <h2>The design</h2>
          <ul>
            <Choice
              name="Save the design"
              text="A file that opens here again, on any computer. Good for sending and for keeping."
              act="Save"
              title="Ctrl or Cmd S"
              onAct={() => void saveDesignFile(design)}
            />
            <Choice
              name="Open a design"
              text="A file that was saved this way. You can also drop it anywhere on the page."
              act="Open…"
              title="Ctrl or Cmd O"
              onAct={chooseFile}
            />
          </ul>
          <h2>On paper</h2>
          <ul>
            <Choice
              name="Drawing sheet"
              text="Plan, section, gear data and title block at a standard scale, to print or keep as a PDF."
              act="Show"
              title="Ctrl or Cmd P"
              onAct={() => show('sheet')}
            />
            <Choice
              name="Parts list"
              text="Every part with its size, material and mass, equal ones counted. Also for a spreadsheet."
              act="Show"
              onAct={() => show('parts')}
            />
          </ul>
          <h2>For other programs</h2>
          <ul>
            <Choice
              name="DXF outline"
              text="True tooth shapes in millimetres, for CAD, laser and wire cutting."
              act="Save"
              onAct={() => void saveDxf(design, flat, flipped)}
            >
              <What design={design} gears={gears.filter(isFlat)} value={flat} onChange={setFlat} />
            </Choice>
            <Choice
              name="STL body"
              text="A closed body in millimetres, for 3D printing. Springs, weights and hands are left out."
              act="Save"
              onAct={() => void saveStl(design, solid)}
            >
              <What design={design} gears={gears} value={solid} onChange={setSolid} />
            </Choice>
            <Choice
              name="SVG plan"
              text="The plan at its real size, for drawing programs."
              act="Save"
              onAct={() => void saveSvg(design, flipped)}
            />
          </ul>
        </div>
      </div>
    </FileFrame>
  );
}

/** What can be passed on to anybody. A link where links work, and a code to paste where they do not. */
function ShareList({ design }: { design: Design }) {
  const [ready, setReady] = useState<Awaited<ReturnType<typeof linkTo>> | null>(null);
  // Made beforehand, because some browsers only copy in the same moment as the click.
  useEffect(() => {
    let current = true;
    void linkTo(design).then((made) => current && setReady(made));
    return () => {
      current = false;
    };
  }, [design]);
  const link = ready?.kind !== 'code';
  return (
    <>
      <ul>
        <Choice
          name={link ? 'Copy a link' : 'Copy a code'}
          text={
            link
              ? `The whole design is inside the link. Whoever opens it can look at it, run it, and change a copy of their own. ${LOCKED ? 'They need the password of this address.' : 'Nobody needs an account.'}`
              : 'The whole design as a line of letters. Your friend pastes it on the start page, under "Open a file or a code".'
          }
          act="Copy"
          first
          onAct={() => void (ready ? copyText(ready.text, ready.kind) : copyLink(design))}
        />
        <Choice
          name="Make a video"
          text="The 3D model while it runs, for a chat, a post or a talk."
          act="Choose…"
          onAct={() => show('video')}
        />
        <Choice
          name="Picture"
          text="The 3D view as it stands now, as a PNG with twice the dots."
          act="Save"
          onAct={() => void savePicture(design)}
        />
      </ul>
      {ready?.kind === 'link' && (
        <details className="more-ways">
          <summary>More</summary>
          <ul>
            <Choice
              name="Copy a code"
              text='If a chat breaks the link, send this line of letters. It is pasted on the start page, under "Open a file or a code".'
              act="Copy"
              onAct={() => void copyText(ready.code, 'code')}
            />
          </ul>
        </details>
      )}
    </>
  );
}

function Choice(props: {
  name: string;
  text: string;
  act: string;
  title?: string;
  /** The one that most people come for. */
  first?: boolean;
  onAct: () => void;
  children?: ReactNode;
}) {
  return (
    <li>
      <p>
        <b>{props.name}</b>
        <span>{props.text}</span>
      </p>
      {props.children}
      <button
        type="button"
        className={props.first ? 'main' : 'act'}
        title={props.title}
        aria-label={`${props.name}: ${props.act}`}
        onClick={props.onAct}
      >
        {props.act}
      </button>
    </li>
  );
}

/** Which part a file is about. */
function What(props: {
  design: Design;
  gears: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <select aria-label="What" value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      <option value="">Everything</option>
      {props.gears.length > 0 && (
        <optgroup label="One gear">
          {props.gears.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </optgroup>
      )}
      {props.design.plates.length > 0 && (
        <optgroup label="One plate">
          {props.design.plates.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

const grams = (v: number | null) => (v === null ? '' : `${Number(v.toPrecision(3))}`);
const size = (v: number | undefined) => (v === undefined ? '' : plain(v));

function PartsList() {
  const { design } = useStore();
  const rows = useMemo(() => partsList(design), [design]);
  const mass = rows.reduce((sum, r) => sum + (r.mass ?? 0) * r.count, 0);
  const pieces = rows.reduce((sum, r) => sum + r.count, 0);
  const save = () => void deliver(`${fileName(design.name)}, parts.csv`, toCsv(rows), 'text/csv');
  return (
    <FileFrame
      title="Parts list"
      tools={
        <button type="button" className="main" disabled={rows.length === 0} onClick={save}>
          Save for a spreadsheet
        </button>
      }
    >
      <div className="parts scroll">
        {rows.length === 0 ? (
          <p className="none">There are no parts yet.</p>
        ) : (
          <>
            <p className="none">
              {pieces} {pieces === 1 ? 'piece' : 'pieces'}. The made parts weigh {weighed(mass)} together.
              Sizes are in millimetres.
            </p>
            <table>
              <thead>
                <tr>
                  {['No.', 'Count', 'Name', 'Kind', 'Material', 'Size', 'Teeth', 'Module', 'Width'].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                  <th>Pitch Ø</th>
                  <th>Outside Ø</th>
                  <th>Mass of one, g</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.no}>
                    <td>{r.no}</td>
                    <td>{r.count}</td>
                    <td className="long">{r.name}</td>
                    <td>{r.what}</td>
                    <td>{r.material || 'Bought'}</td>
                    <td>{r.size}</td>
                    <td>{r.teeth}</td>
                    <td>{size(r.module)}</td>
                    <td>{size(r.width)}</td>
                    <td>{size(r.pitch)}</td>
                    <td>{size(r.outside)}</td>
                    <td>{grams(r.mass)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </FileFrame>
  );
}

/** Where the page may not save files or use the clipboard, the text can still be copied. */
function ByHand({ name, text, what }: { name: string; text: string; what?: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!what) return;
    area.current?.focus();
    area.current?.select();
  }, [what]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      area.current?.select();
      if (!document.execCommand('copy')) return;
    }
    setCopied(true);
  };
  return (
    <div className="by-hand">
      <section aria-label={name}>
        <h2>{name}</h2>
        <p>
          {what
            ? `This page may not use the clipboard by itself. The ${what} is selected already: press Ctrl or Cmd C, or hold it down and choose Copy.`
            : 'This page may not save files on your computer. Copy the text, paste it into an empty text file and give that file the name above.'}
        </p>
        <textarea
          ref={area}
          readOnly
          value={text}
          aria-label={what ? `The ${what}` : 'Content of the file'}
        />
        <p className="acts-line">
          <button type="button" className="main" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="act" onClick={() => useFiles.setState({ shown: null })}>
            Close
          </button>
        </p>
      </section>
    </div>
  );
}
