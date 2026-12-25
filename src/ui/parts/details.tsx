import type { ReactNode } from 'react';
import type { Design } from '../../engine/design';
import { hoursPerDay } from '../../engine/strength';
import { lasting } from '../../engine/strong/life';
import { analyse } from '../../state/analysis';
import { Fact } from '../Fields';
import { fixed, significant, torque } from '../format';

const force = (n: number) => (n < 0.1 ? `${significant(n * 1000)} mN` : `${significant(n)} N`);
const power = (w: number) => (w < 0.1 ? `${significant(w * 1000)} mW` : `${significant(w)} W`);
const length = (mm: number) => (mm < 0.01 ? `${significant(mm * 1000)} µm` : `${significant(mm)} mm`);

const Closed = ({ children }: { children: ReactNode }) => (
  <section>
    <details className="more">
      <summary>Details</summary>
      {children}
    </details>
  </section>
);

const Safety = ({ value }: { value: number }) => (
  <Fact label="Safety" bad={value < 1}>
    {value > 100 ? 'over 100' : `${fixed(value, 1)} times`}
  </Fact>
);
const Lasts = ({ design, hours }: { design: Design; hours: number }) => (
  <Fact label="Lasts">{hours === 0 ? 'not at full load' : lasting(hours, hoursPerDay(design))}</Fact>
);

/** Forces and stresses in one gear, when the design pulls as hard as it can. Closed until somebody asks. */
export function GearDetails({ design, id }: { design: Design; id: string }) {
  const g = analyse(design).strength().gears.get(id);
  if (!g || g.forces.along === 0) return null;
  return (
    <Closed>
      <Lasts design={design} hours={Math.min(...Object.values(g.hours))} />
      <Safety value={g.safety} />
      {g.torque > 0 && <Fact label="Torque on it">{torque(g.torque).join(' ')}</Fact>}
      <Fact label="Force on a tooth">{force(g.forces.along)}</Fact>
      <Fact label="Force that pushes it aside">{force(g.forces.apart)}</Fact>
      {g.forces.axial > 0 && <Fact label="Force along its arbor">{force(g.forces.axial)}</Fact>}
      <Fact label="Bending stress">{significant(g.bending)} MPa</Fact>
      {g.contact !== null && <Fact label="Pressure between teeth">{significant(g.contact)} MPa</Fact>}
      {g.speed > 0.001 && <Fact label="Speed of the teeth">{significant(g.speed)} m/s</Fact>}
      {g.worm && <Fact label="Warmth of the oil">{significant(g.worm.warm)} °C</Fact>}
    </Closed>
  );
}

export function ArborDetails({ design, id }: { design: Design; id: string }) {
  const a = analyse(design).strength().arbors.get(id);
  if (!a || a.stress === 0) return null;
  return (
    <Closed>
      <Lasts design={design} hours={a.hours} />
      <Safety value={a.safety} />
      <Fact label="Stress in it">{significant(a.stress)} MPa</Fact>
      <Fact label="Bends by">{length(a.bend)}</Fact>
      {a.twist > 0 && <Fact label="Twists by">{significant(a.twist)}°</Fact>}
      {a.bearings.map((b, i) => {
        const seat = a.seats[i];
        return (
          <div key={b.name} className="lot">
            <Fact label={`Load on ${b.name}`}>{force(b.force)}</Fact>
            {seat && seat.pressure !== null && b.force > 0 && (
              <Fact label="Pressure in the hole">{significant(seat.pressure)} MPa</Fact>
            )}
            {seat && b.force > 0 && (
              <Fact label="This bearing lasts">
                {seat.hours === 0 ? 'not at full load' : lasting(seat.hours, hoursPerDay(design))}
              </Fact>
            )}
          </div>
        );
      })}
    </Closed>
  );
}

/** Where the power goes, for the whole design. */
export function PowerDetails({ design }: { design: Design }) {
  const { train, strength } = analyse(design);
  if (train.conflicts.length > 0) return null;
  const { efficiency, losses } = strength();
  const shares = [...efficiency.values()].filter((e): e is number => e !== null);
  const lost = [...losses.values()].reduce((a, b) => a + b, 0);
  if (shares.length === 0) return null;
  return (
    <Closed>
      {shares.map((e, i) => (
        <Fact key={i} label="Power that comes through">
          {fixed(e * 100, 1)} %
        </Fact>
      ))}
      {lost > 0 && <Fact label="Lost as heat">{power(lost)}</Fact>}
    </Closed>
  );
}
