import { InstancedMesh, Matrix4, Mesh, Vector3 } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import type { Design, Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { Batch, DRAWN_TOGETHER, weld } from '../src/scene/Batch';
import { DesignView } from '../src/scene/DesignView';
import { FACTS, ghost } from '../src/scene/materials';
import { Sharpness } from '../src/scene/sharpness';
import { extrude } from '../src/scene/solids';
import { analyse } from '../src/state/analysis';
import { usePanels } from '../src/state/panels';
import { simulation } from '../src/state/simulation';
import { useStore } from '../src/state/store';
import { matrixOf } from '../src/ui/painter';

const show = (id: string) => {
  const design = EXAMPLES.find((e) => e.id === id)?.design;
  if (!design) throw new Error(id);
  const view = new DesignView(design, analyse(design), false);
  const state = { explode: 0, cover: 'solid', selection: [], hovered: null, hidden: [], faults: new Set() };
  const update = (other: object = {}) => {
    view.update({ ...state, ...other } as Parameters<DesignView['update']>[0]);
    view.root.updateMatrixWorld(true);
  };
  update();
  return { design, view, update, batch: new Batch(view.root) };
};
/** The parts of the model that still have to be drawn one by one. */
const alone = (view: DesignView) => {
  const found: Mesh[] = [];
  view.root.traverseVisible((o) => {
    if (o instanceof Mesh && o.layers.mask !== 1 << DRAWN_TOGETHER) found.push(o);
  });
  return found;
};
const drawn = (batch: Batch) => batch.group.children as Mesh[];
/** The matrix that the table of a batch has for a body. */
const placeOf = (mesh: Mesh, body: number) => {
  const { image } = mesh.userData.facts;
  const at = body * FACTS.texels * 4;
  const rows = [...(image.data as Float32Array).slice(at, at + 12)] as Parameters<Matrix4['set']>;
  return new Matrix4().set(...(rows.concat([0, 0, 0, 1]) as unknown as Parameters<Matrix4['set']>));
};

describe('drawing all bodies in one go', () => {
  it('keeps every face of a body, with far fewer points', () => {
    const body = extrude(
      [
        [0, 0],
        [9, 0],
        [9, 5],
        [0, 5],
      ],
      [],
      0,
      3,
      0.4,
    );
    const { position, normal, index } = weld(body);
    const from = body.getAttribute('position').array;
    const lit = body.getAttribute('normal').array;
    expect(index.length * 3).toBe(from.length);
    expect(position.length).toBeLessThan(from.length * 0.7);
    for (let i = 0; i < index.length; i++)
      for (let k = 0; k < 3; k++) {
        expect(position[(index[i] as number) * 3 + k]).toBe(from[i * 3 + k]);
        expect(normal[(index[i] as number) * 3 + k]).toBe(lit[i * 3 + k]);
      }
  });

  it('leaves next to nothing to be drawn by itself', () => {
    for (const { id } of EXAMPLES) {
      // The faces of dials are painted in a browser only.
      if (
        typeof document === 'undefined' &&
        EXAMPLES.find((e) => e.id === id)?.design.plates.some((p) => p.role === 'dial')
      )
        continue;
      const { view, batch } = show(id);
      batch.sync();
      expect(drawn(batch), id).toHaveLength(1);
      expect(alone(view).filter((m) => !(m instanceof InstancedMesh)).length, id).toBeLessThan(14);
    }
  });

  it('puts every point where the model has it', () => {
    const { view, batch, update } = show('gearbox');
    update({ explode: 0.6 });
    batch.sync();
    const [mesh] = drawn(batch) as [Mesh];
    const points = mesh.geometry.getAttribute('position');
    const bodies = mesh.geometry.getAttribute('body');
    const sources: Mesh[] = [];
    view.root.traverse((o) => {
      if (o instanceof Mesh && o.layers.mask === 1 << DRAWN_TOGETHER) sources.push(o);
    });
    const starts = Array.from({ length: bodies.count }, (_, i) => i).filter(
      (i) => i === 0 || bodies.getX(i) !== bodies.getX(i - 1),
    );
    expect(starts).toHaveLength(sources.length);
    starts.forEach((start, n) => {
      const source = sources[n] as Mesh;
      const here = new Vector3().fromBufferAttribute(points, start);
      const there = new Vector3().fromBufferAttribute(source.geometry.getAttribute('position'), 0);
      here.applyMatrix4(placeOf(mesh, bodies.getX(start)));
      expect(here.distanceTo(there.applyMatrix4(source.matrixWorld))).toBeLessThan(1e-4);
    });
  });

  it('says when something has changed, and lets go of what is hidden or an outline', () => {
    const { view, batch, update } = show('gearbox');
    expect(batch.sync()).toBe(true);
    update();
    expect(batch.sync()).toBe(false);
    update({ cover: 'clear' });
    expect(batch.sync()).toBe(true);
    const outlines = alone(view);
    expect(outlines.length).toBeGreaterThan(0);
    expect(outlines.every((m) => m.material === ghost)).toBe(true);
    update();
    batch.sync();
    expect(alone(view)).toHaveLength(0);
  });

  it('follows a drag without growing', () => {
    const { design, view, batch, update } = show('gearbox');
    batch.sync();
    const gear = design.parts.find((p) => p.kind === 'gear');
    if (gear?.kind !== 'gear') throw new Error('no gear');
    for (let i = 1; i <= 30; i++) {
      const parts = design.parts.map((p) => (p === gear ? { ...gear, width: gear.width + i * 0.1 } : p));
      const next = { ...design, parts };
      expect(view.follow(next, analyse(next).staffs)).toBe(true);
      update();
      expect(batch.sync()).toBe(true);
      expect(alone(view)).toHaveLength(0);
    }
    expect(drawn(batch).length).toBeLessThan(4);
  });
});

describe('a design that was opened a moment ago', () => {
  vi.stubGlobal('window', globalThis);
  it('can be shown before the machine has made its first step', () => {
    const [watch, stopwatch] = ['watch', 'chronograph'].map(
      (id) => EXAMPLES.find((e) => e.id === id)?.design,
    ) as [Design, Design];
    const part = stopwatch.parts.find((p) => p.kind === 'chronograph') as Part;
    useStore.getState().open(watch);
    simulation.catchUp();
    useStore.getState().open(stopwatch);
    simulation.catchUp();
    expect(Object.keys(simulation.motion(part)).length).toBeGreaterThan(0);
  });
});

describe('the sharpness of the 3D view', () => {
  const run = (sharp: Sharpness, seconds: number, frame: (ratio: number) => number) => {
    for (let t = 0; t < seconds; ) {
      const dt = frame(sharp.ratio);
      sharp.count(dt);
      t += dt;
    }
    return sharp.ratio;
  };

  it('stays as it is on a fast machine', () => {
    expect(run(new Sharpness(2), 20, () => 1 / 60)).toBe(2);
  });
  it('is lowered where that helps, and does not go to and fro', () => {
    const sharp = new Sharpness(2);
    const slow = (ratio: number) => Math.max(1 / 60, (ratio * ratio) / 75);
    const found = run(sharp, 30, slow);
    expect(slow(found)).toBeLessThan(1 / 42);
    expect(run(sharp, 30, slow)).toBe(found);
  });
  it('is kept where the pictures come slowly for another reason', () => {
    expect(run(new Sharpness(2), 20, () => 1 / 30)).toBe(2);
  });
  it('comes back once the machine has time again', () => {
    const sharp = new Sharpness(2);
    let busy = true;
    const frame = (ratio: number) => (busy ? ratio / 60 : 1 / 60);
    expect(run(sharp, 3, frame)).toBeLessThan(2);
    busy = false;
    expect(run(sharp, 20, frame)).toBe(2);
  });
});

describe('painting a drawing', () => {
  it('reads places as SVG has them', () => {
    const near = (text: string, all: number[]) =>
      matrixOf(text).forEach((v, i) => {
        expect(v).toBeCloseTo(all[i] as number, 9);
      });
    near('', [1, 0, 0, 1, 0, 0]);
    near('translate(3 4)', [1, 0, 0, 1, 3, 4]);
    near('translate(3, 4) rotate(90)', [0, 1, -1, 0, 3, 4]);
    near('rotate(90 1 0)', [0, 1, -1, 0, 1, -1]);
    near('translate(2 0) scale(0.5 1)', [0.5, 0, 0, 1, 2, 0]);
    near('scale(2)', [2, 0, 0, 2, 0, 0]);
    near('matrix(1 2 3 4 5e-1 -6)', [1, 2, 3, 4, 0.5, -6]);
  });
});

describe('a part of another design', () => {
  it('stands still, whatever is running', () => {
    // The 3D view gets ready with a sample before anything is opened.
    for (const running of [EXAMPLES[0], EXAMPLES.at(-1)]) {
      useStore.getState().open(running?.design as Design);
      simulation.catchUp();
      for (const { id, design } of EXAMPLES)
        for (const part of design.parts) expect(() => simulation.motion(part), id).not.toThrow();
    }
  });
});

describe('the panels at the side', () => {
  it('come back when something in them is asked for', () => {
    const { fold, set } = usePanels.getState();
    fold('tree', true);
    fold('properties', true);
    set({ graphs: true });
    expect(usePanels.getState().folded).toEqual({ tree: true, properties: true });
    set({ history: true });
    expect(usePanels.getState().folded).toEqual({ tree: false, properties: true });
    set({ finder: true });
    expect(usePanels.getState().folded).toEqual({ tree: false, properties: false });
  });
});
