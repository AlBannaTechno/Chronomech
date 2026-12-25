import { updatePart } from '../engine/compose';
import {
  GEAR_TYPES,
  isGear,
  isMachine,
  KITS,
  MATERIALS,
  nameOf,
  outerRadius,
  wormRadius,
} from '../engine/design';
import { pitchRadius } from '../engine/gear';
import { periodOf } from '../engine/regulator';
import { analyse } from '../state/analysis';
import { useStore } from '../state/store';
import { NumberField } from './Fields';
import { duration, significant, torque } from './format';
import { Known } from './Hint';

/** All gears and arbors in numbers, the way they go to the workshop. */
export function Table() {
  const { design, selection, select, edit } = useStore();
  const { train, torques, staffs, speedOf, strength } = analyse(design);
  const strong = strength().gears;
  const kit = KITS[design.kind];
  const gears = design.parts.filter(isGear);
  const mm = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  return (
    <div className="tables scroll">
      <h2>Gears</h2>
      {gears.length === 0 && <p className="none">No gears yet.</p>}
      {gears.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Teeth</th>
              <th>
                <Known>Module</Known>
              </th>
              <th>
                <Known>Pitch Ø</Known>
              </th>
              <th>
                <Known>Outside Ø</Known>
              </th>
              <th>Width</th>
              <th>Height</th>
              <th>Material</th>
              <th>Arbor</th>
              <th>
                <Known>Safety</Known>
              </th>
            </tr>
          </thead>
          <tbody>
            {gears.map((g) => {
              const safety = strong.get(g.id)?.safety;
              return (
                <tr key={g.id} data-chosen={selection.includes(g.id)}>
                  <th scope="row">
                    <button type="button" className="link" onClick={() => select(g.id)}>
                      {g.name}
                    </button>
                  </th>
                  <td>{GEAR_TYPES[g.type].name}</td>
                  <td>
                    <NumberField
                      {...{ label: `Teeth of ${g.name}`, value: g.teeth, whole: true }}
                      {...{ min: g.type === 'worm' ? 1 : 6, max: g.type === 'worm' ? 8 : 400 }}
                      onChange={(teeth) => edit(updatePart(design, g.id, { teeth }))}
                    />
                  </td>
                  <td>{g.module}</td>
                  <td>{mm(2 * (g.type === 'worm' ? wormRadius(g) : pitchRadius(g)))}</td>
                  <td>{mm(2 * outerRadius(g))}</td>
                  <td>
                    <NumberField
                      {...{ label: `Width of ${g.name}`, value: g.width, min: kit.step, step: kit.step * 5 }}
                      onChange={(width) => edit(updatePart(design, g.id, { width }))}
                    />
                  </td>
                  <td>{mm(g.at)}</td>
                  <td>{MATERIALS[g.material].name}</td>
                  <td>{nameOf(design, g.arborId)}</td>
                  <td data-bad={safety !== undefined && safety < 1}>
                    {safety === undefined ? '–' : safety > 100 ? 'over 100' : safety.toFixed(1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <h2>Arbors</h2>
      {design.arbors.length === 0 && <p className="none">No arbors yet.</p>}
      {design.arbors.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>X</th>
              <th>Y</th>
              <th>Diameter</th>
              <th>Lower end</th>
              <th>Upper end</th>
              <th>
                <Known>Turns in</Known>
              </th>
              <th>{!isMachine(design) ? 'One turn takes' : 'Speed, rpm'}</th>
              <th>
                <Known>Torque</Known>
              </th>
            </tr>
          </thead>
          <tbody>
            {design.arbors.map((a) => {
              const staff = staffs.find((s) => s.id === a.id);
              const period = periodOf(design, train, a.id);
              const full = torques.get(a.id) ?? 0;
              return (
                <tr key={a.id} data-chosen={selection.includes(a.id)}>
                  <th scope="row">
                    <button type="button" className="link" onClick={() => select(a.id)}>
                      {a.name}
                    </button>
                  </th>
                  <td>{mm(a.x)}</td>
                  <td>{mm(a.y)}</td>
                  <td>{mm(a.diameter)}</td>
                  <td>{staff ? mm(staff.from) : '–'}</td>
                  <td>{staff ? mm(staff.to) : '–'}</td>
                  <td>{staff?.bearings.map((b) => b.name).join(', ') || '–'}</td>
                  <td>{period !== null ? duration(period) : significant(Math.abs(speedOf(a.id)))}</td>
                  <td>{full === 0 ? '–' : torque(full).join(' ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="none">Lengths in millimetres. Heights count from the underside of the main plate.</p>
    </div>
  );
}
