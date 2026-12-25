import type { Design, Part } from '../engine/design';
import { specOf } from '../engine/parts';
import type { Memory, Moment, Note, Now } from '../engine/parts/types';

/** What the simulation knows at one moment, for one part. */
export type Look = (part: Part) => Now;

/** Bells that would sound closer together than this are heard as one, seconds. */
const APART = 0.06;

/**
 * What parts remember while a design runs: a stopwatch that is started, an alarm that rings, a clock that
 * strikes. It belongs to the run and not to the design, so it is never saved and nothing in it can be undone.
 */
export class Acts {
  private readonly memories = new Map<string, Memory>();
  private readonly quiet = new Map<string, number>();

  /** Called with every sound. Left out, nothing is heard. */
  constructor(private readonly heard?: (note: Note, pace: number) => void) {}

  clear() {
    this.memories.clear();
  }

  memoryOf(id: string): Memory | undefined {
    return this.memories.get(id);
  }

  private moment(design: Design, now: Now, dt: number, pace: number): Moment {
    const sound = (note: Note) => {
      if ((this.quiet.get(note.on) ?? 0) > 0) return;
      this.quiet.set(note.on, APART);
      this.heard?.(note, pace);
    };
    return { design, days: now.days, turned: now.turned ?? 0, dt, pace, sound };
  }

  /** Lets every part do what it does by itself, after its arbors have moved. */
  step(design: Design, look: Look, dt: number, pace: number) {
    for (const [on, left] of this.quiet) this.quiet.set(on, left - dt);
    for (const part of design.parts) {
      const { act } = specOf(part);
      if (!act) continue;
      const moment = this.moment(design, look(part), dt, pace);
      const memory = this.memories.get(part.id) ?? act.start(part, moment);
      this.memories.set(part.id, act.step(part, memory, moment));
    }
  }

  /** Presses a button of a part. */
  push(design: Design, part: Part, look: Look, key: string) {
    const { act } = specOf(part);
    if (!act?.push) return;
    const moment = this.moment(design, look(part), 0, 1);
    const memory = this.memories.get(part.id) ?? act.start(part, moment);
    this.memories.set(part.id, act.push(part, memory, key, moment));
  }
}
