import { useEffect, useMemo, useRef, useState } from 'react';
import { type Design, KITS, sourceOf } from '../engine/design';
import {
  type Answer,
  findMovements,
  findTrains,
  lengthOf,
  type MovementAnswer,
  type Wish,
} from '../engine/finder';
import { layTrain } from '../engine/layTrain';
import { analyse } from '../state/analysis';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { millimetres } from './Dimension';
import { Check, NumberField, SelectField } from './Fields';
import { fixed, significant } from './format';
import { Icon } from './Icon';

/** Tooth sizes along the train of a movement, from the barrel to the escape wheel. */
const TRAIN_MODULES = { watch: [0.16, 0.11, 0.1, 0.09], clock: [1, 0.8, 0.7, 0.7] };
const BEATS = {
  watch: [18000, 21600, 25200, 28800, 36000],
  clock: [3600, 5400, 7200, 9000, 10800, 14400, 18000],
};
const SPEEDS = { watch: [1, 60], clock: [1, 60], machine: [3000, 150], large: [12, 100] } as const;
type Timed = 'watch' | 'clock';
const isTimed = (kind: Design['kind']): kind is Timed => kind === 'watch' || kind === 'clock';

/** Says in plain words what a train should do, and gets the gears for it. */
export function Finder() {
  const { design, selection, tool } = useStore();
  const { set } = usePanels();
  // It opens with empty hands, and makes room for the settings of the next tool that is picked.
  const ready = useRef(false);
  useEffect(() => {
    if (tool === 'select') ready.current = true;
    else if (ready.current) set({ finder: false });
    else useStore.getState().set({ tool: 'select' });
  }, [tool, set]);
  const timed = isTimed(design.kind);
  const [whole, setWhole] = useState(timed);
  const picked = design.parts.find((p) => p.id === selection[0])?.arborId ?? selection[0];
  const arbor = design.arbors.find((a) => a.id === picked && !a.lying);
  return (
    <aside className="properties scroll finder" aria-label="Find gears">
      <header className="head">
        <button type="button" className="link" onClick={() => set({ finder: false })}>
          <Icon name="back" /> Close
        </button>
        <h1>Find gears</h1>
        <p>Say what it should do. The teeth follow.</p>
        {timed && (
          <div className="segments">
            <button type="button" aria-pressed={whole} onClick={() => setWhole(true)}>
              Whole movement
            </button>
            <button type="button" aria-pressed={!whole} onClick={() => setWhole(false)}>
              Any speed
            </button>
          </div>
        )}
      </header>
      {timed && whole ? (
        <Movement key={design.id} design={design} kind={design.kind as Timed} />
      ) : (
        <Speeds key={`${design.id} ${arbor?.id}`} design={design} from={arbor} />
      )}
    </aside>
  );
}

const more = 'More choices';

/** From one speed to another. */
function Speeds({ design, from }: { design: Design; from: Design['arbors'][number] | undefined }) {
  const kit = KITS[design.kind];
  const { train, speed } = analyse(design);
  const motor = sourceOf(design)?.kind === 'motor';
  const own = from && motor ? Math.abs(speed * train.ratio(from.id)) : 0;
  const [usualIn, usualOut] = SPEEDS[design.kind];
  const [input, setInput] = useState<number>(own > 0 ? Number(own.toPrecision(4)) : usualIn);
  const [output, setOutput] = useState<number>(own > 0 ? Number((own / 5).toPrecision(2)) : usualOut);
  const [chained, setChained] = useState(true);
  const small = design.kind === 'watch' || design.kind === 'clock';
  const [wish, setWish] = useState<Omit<Wish, 'ratio' | 'modules'>>({
    ...{ least: small ? 8 : 18, most: 100, slim: small ? 0 : 17 },
  });
  const [module, setModule] = useState(kit.module);
  const change = (patch: Partial<typeof wish>) => setWish({ ...wish, ...patch });
  const modules = useMemo(() => [module], [module]);
  const answers = useMemo(
    () => findTrains({ ...wish, ratio: output / input, modules, shaft: kit.arbor }),
    [wish, output, input, modules, kit],
  );
  const goes = from && chained ? from : undefined;
  return (
    <>
      <section>
        <h2>Speed</h2>
        <NumberField
          {...{ label: 'From', value: input, unit: 'rpm', min: 0.001, max: 1e6, onChange: setInput }}
        />
        <NumberField
          {...{ label: 'To', value: output, unit: 'rpm', min: 0.001, max: 1e6, onChange: setOutput }}
        />
        <p className="none">
          {input === output
            ? 'The same speed.'
            : `${significant(Math.max(input / output, output / input))} times ${input > output ? 'slower, with as much more force' : 'faster, with as much less force'}. rpm means turns a minute.`}
        </p>
        {from && <Check label={`Continue from ${from.name}`} checked={chained} onChange={setChained} />}
        {!from && design.arbors.length > 0 && (
          <p className="none">To continue from an arbor of the drawing, click it.</p>
        )}
      </section>
      <details>
        <summary>{more}</summary>
        <SelectField
          label="Pairs of gears"
          value={wish.stages ?? 0}
          options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: n === 0 ? 'Whatever fits' : `${n}` }))}
          onChange={(n) => {
            const { stages: _, ...rest } = wish;
            setWish(n === 0 ? rest : { ...rest, stages: n });
          }}
        />
        <SelectField
          label="Turns"
          value={wish.turning ?? 'either'}
          options={[
            { value: 'either', label: 'Either way' },
            { value: 'same', label: 'The same way' },
            { value: 'opposite', label: 'The other way' },
          ]}
          onChange={(way) => {
            const { turning: _, ...rest } = wish;
            setWish(way === 'either' ? rest : { ...rest, turning: way });
          }}
        />
        <SelectField
          label="Module"
          value={module}
          options={kit.modules.map((m) => ({ value: m, label: `${m} mm` }))}
          onChange={setModule}
        />
        <NumberField
          {...{ label: 'Fewest teeth', value: wish.least, whole: true, buttons: true, min: 6, max: 60 }}
          onChange={(least) => change({ least })}
        />
        <NumberField
          {...{ label: 'Most teeth', value: wish.most, whole: true, min: 20, max: 300, step: 5 }}
          onChange={(most) => change({ most })}
        />
        <NumberField
          {...{ label: 'Longest, 0 for any', value: wish.room ?? 0, unit: 'mm', min: 0, max: 99999 }}
          onChange={(room) => {
            const { room: _, ...rest } = wish;
            setWish(room > 0 ? { ...rest, room } : rest);
          }}
        />
        <Check
          label="End in line with the start"
          checked={wish.inLine === true}
          onChange={(inLine) => change({ inLine })}
        />
        <Check
          label="Let all teeth wear evenly"
          checked={wish.evenWear === true}
          onChange={(evenWear) => change({ evenWear })}
        />
      </details>
      <Answers
        answers={answers}
        modules={modules}
        inLine={wish.inLine === true}
        say={(a) => `${significant(input * a.ratio)} rpm, ${off(a.error)}`}
        nothing="No gears do this within these limits. Allow more teeth or more pairs."
        put={(a) => {
          const taken = new Set(design.arbors.map((x) => x.name));
          const names = a.pairs.map(() => '').concat('');
          if (!small && !goes && !taken.has('Input shaft')) names[0] = 'Input shaft';
          if (!small && !taken.has('Output shaft')) names[names.length - 1] = 'Output shaft';
          return layTrain(design, {
            ...{ pairs: a.pairs, modules, inLine: wish.inLine === true, names },
            ...(goes ? { from: goes.id } : {}),
          });
        }}
      />
    </>
  );
}

const ORDINALS = ['Centre arbor', 'Third arbor', 'Fourth arbor', 'Fifth arbor'];

/** Names of the arbors of a movement, as watchmakers call them. */
function arborNames(a: MovementAnswer, kind: Timed): string[] {
  return [...a.pairs, null].map((_, i) => {
    if (i === a.pairs.length) return 'Escape arbor';
    if (i === 0) return kind === 'watch' ? 'Barrel arbor' : 'Great arbor';
    return i < a.centre ? 'Intermediate arbor' : (ORDINALS[i - a.centre] ?? '');
  });
}

/** Everything between the barrel and the escape wheel, with hands that keep time. */
function Movement({ design, kind }: { design: Design; kind: Timed }) {
  const kit = KITS[kind];
  const watch = kind === 'watch';
  const [beats, setBeats] = useState(watch ? 18000 : 7200);
  const [seconds, setSeconds] = useState(true);
  const [hours, setHours] = useState(watch ? 40 : 192);
  const [turns, setTurns] = useState(watch ? 6 : 14);
  const [escapeTeeth, setEscapeTeeth] = useState(watch ? 15 : 30);
  const [least, setLeast] = useState(watch ? 7 : 8);
  const [most, setMost] = useState(watch ? 100 : 120);
  const modules = TRAIN_MODULES[kind];
  const answers = useMemo(
    () =>
      findMovements({
        beats,
        escape: escapeTeeth,
        seconds,
        hours,
        turns,
        least,
        most,
        modules,
        shaft: kit.arbor,
      }),
    [beats, escapeTeeth, seconds, hours, turns, least, most, modules, kit],
  );
  return (
    <>
      <section>
        <h2>The movement</h2>
        <SelectField
          label={watch ? 'Beats per hour' : 'Pendulum'}
          value={beats}
          options={BEATS[kind].map((b) => ({
            value: b,
            label: watch ? fixed(b, 0) : `${fixed(b / 3600, b % 3600 === 0 ? 0 : 1)} ticks a second`,
          }))}
          onChange={(b) => {
            setBeats(b);
            // Fast watches have more teeth on the escape wheel, or their last wheel would get too large.
            if (watch) setEscapeTeeth(b >= 36000 ? 25 : b >= 25200 ? 20 : 15);
          }}
        />
        <NumberField
          {...{ label: 'Runs for', value: hours, unit: 'hours', min: 4, max: 1000, step: watch ? 1 : 24 }}
          onChange={setHours}
        />
        <Check label="With an arbor for a seconds hand" checked={seconds} onChange={setSeconds} />
      </section>
      <details>
        <summary>{more}</summary>
        <NumberField
          {...{
            label: 'Escape wheel teeth',
            value: escapeTeeth,
            whole: true,
            buttons: true,
            min: 10,
            max: 40,
          }}
          onChange={setEscapeTeeth}
        />
        <NumberField
          {...{ label: watch ? 'Turns of the barrel' : 'Turns of the drum', value: turns, min: 1, max: 60 }}
          onChange={setTurns}
        />
        <NumberField
          {...{ label: 'Fewest teeth', value: least, whole: true, buttons: true, min: 6, max: 20 }}
          onChange={setLeast}
        />
        <NumberField
          {...{ label: 'Most teeth', value: most, whole: true, min: 40, max: 200, step: 5 }}
          onChange={setMost}
        />
      </details>
      <Answers
        answers={answers}
        modules={modules}
        say={(a) => {
          const start = (a as MovementAnswer).centre;
          const first = a.pairs.slice(0, start).reduce((r, p) => (r * p.driver) / p.driven, 1);
          return `Exact time, runs ${significant(turns * first)} hours`;
        }}
        nothing="No train keeps exact time within these limits. Allow more teeth, or leave out the seconds."
        put={(a) => {
          const answer = a as MovementAnswer;
          return layTrain(design, {
            ...{ pairs: a.pairs, modules, start: answer.centre, names: arborNames(answer, kind) },
          });
        }}
      />
    </>
  );
}

const off = (error: number) => {
  const size = Math.abs(error) * 100;
  if (size < 5e-4) return 'exact';
  return `${size < 0.01 ? 'under 0.01' : Number(size.toPrecision(2))}% ${error > 0 ? 'fast' : 'slow'}`;
};

function Answers(props: {
  answers: Answer[];
  modules: number[];
  inLine?: boolean;
  say: (a: Answer) => string;
  nothing: string;
  put: (a: Answer) => { design: Design; arbors: string[] };
}) {
  const { answers, modules, inLine = false, say, nothing, put } = props;
  const { edit, set, fitted } = useStore();
  const panels = usePanels();
  const [chosen, setChosen] = useState(0);
  const at = Math.min(chosen, answers.length - 1);
  const answer = answers[at];
  const add = () => {
    if (!answer) return;
    const made = put(answer);
    edit(made.design, [made.arbors.at(-1) as string]);
    set({
      fitted: fitted + 1,
      tool: 'select',
      notice: 'The gears are in place. Undo takes them away again.',
    });
    panels.set({ finder: false });
  };
  return (
    <section className="answers">
      <h2>{answers.length > 1 ? `${answers.length} ways to do it` : 'Gears'}</h2>
      {answers.length === 0 && <p className="none">{nothing}</p>}
      <ul>
        {answers.map((a, i) => (
          <li key={a.pairs.map((p) => `${p.driver}/${p.driven}`).join(' ')}>
            <button type="button" aria-pressed={i === at} onClick={() => setChosen(i)}>
              <Row answer={a} modules={modules} inLine={inLine} />
              <b>{a.pairs.map((p) => `${p.driver} → ${p.driven}`).join(', ')}</b>
              <span>{say(a)}</span>
              <span>
                {a.length >= 1000 ? `${fixed(a.length / 1000, 2)} m` : millimetres(a.length)} long in a row
              </span>
            </button>
          </li>
        ))}
      </ul>
      {answer && (
        <button type="button" className="main" onClick={add}>
          Put it on the drawing
        </button>
      )}
    </section>
  );
}

/** The gears as circles, touching each other from left to right. */
function Row({ answer, modules, inLine }: { answer: Answer; modules: number[]; inLine: boolean }) {
  const circles: { x: number; r: number; key: string }[] = [];
  let x = 0;
  answer.pairs.forEach((p, i) => {
    const m = modules[Math.min(i, modules.length - 1)] ?? 1;
    circles.push({ x, r: (m * p.driver) / 2, key: `${i} in` });
    x += ((inLine && i % 2 === 1 ? -1 : 1) * (m * (p.driver + p.driven))) / 2;
    circles.push({ x, r: (m * p.driven) / 2, key: `${i} out` });
  });
  const left = Math.min(...circles.map((c) => c.x - c.r));
  const wide = lengthOf(answer.pairs, modules, inLine);
  const high = Math.max(...circles.map((c) => c.r));
  const pad = wide * 0.02;
  return (
    <svg viewBox={`${left - pad} ${-high - pad} ${wide + 2 * pad} ${2 * (high + pad)}`} aria-hidden="true">
      <g className="ink">
        {[...circles]
          .sort((a, b) => b.r - a.r)
          .map((c) => (
            <g key={c.key}>
              <circle cx={c.x} cy={0} r={c.r} fill="#e9d3a9" fillOpacity={0.55} />
              <circle cx={c.x} cy={0} r={wide * 0.006} fill="#4a3d32" />
            </g>
          ))}
      </g>
    </svg>
  );
}
