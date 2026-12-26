/** Pictures a second below which a coarser picture is tried, and above which there is room for a finer one. */
const [SLOW, FAST] = [42, 54];
const LEAST = 0.75;
/** Seconds between two decisions. */
const EVERY = 2;

/**
 * How many dots the 3D view has for each pixel of the page. A slow machine gets fewer, but only while that makes
 * it faster: a tablet that saves power shows 30 pictures a second whatever they look like.
 */
export class Sharpness {
  ratio: number;
  private time = 0;
  private frames = 0;
  /** The last step down, until it is known whether it helped. */
  private trial: { ratio: number; seconds: number } | null = null;
  private raised = false;
  private settled = false;

  constructor(private readonly best: number) {
    this.ratio = best;
  }

  /** Something else is shown, which may be faster or slower to draw. */
  restart() {
    Object.assign(this, { time: 0, frames: 0, trial: null, raised: false, settled: false });
  }

  /** Counts a picture and the seconds since the one before. True when the ratio has changed. */
  count(seconds: number): boolean {
    if (seconds > 0.5) return false; // The tab was in the background.
    this.time += seconds;
    this.frames++;
    if (this.time < EVERY) return false;
    const mean = this.time / this.frames;
    this.time = 0;
    this.frames = 0;
    return this.decide(mean);
  }

  private decide(seconds: number): boolean {
    const { trial, ratio } = this;
    this.trial = null;
    if (this.settled) return false;
    if (trial && seconds > trial.seconds * 0.92) {
      this.settled = true;
      this.ratio = trial.ratio;
    } else if (seconds > 1 / SLOW && ratio > LEAST) {
      // What was too much a moment ago is not tried once more.
      if (this.raised) this.settled = true;
      else this.trial = { ratio, seconds };
      this.ratio = Math.max(LEAST, ratio * 0.8);
    } else if (seconds < 1 / FAST && ratio < this.best) {
      this.raised = true;
      this.ratio = Math.min(this.best, ratio * 1.25);
    }
    return this.ratio !== ratio;
  }
}
