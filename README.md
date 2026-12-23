# Chronomech

A 3D simulator of gearboxes, watches and clocks that runs in the browser. Gears have true involute teeth, and every speed, torque and tick on screen comes from a physical model.

Two modes:

- **Design**: start from any machine in the library. Drag gears until they snap into mesh, change teeth, sizes and layers, and add gears on the same shaft or planetary stages. Overlaps, jams and gaps in the train are pointed out as you work. Every change can be undone.
- **Run**: drive a gearbox with a motor and a brake, or wind a clock, regulate it, speed up time and try it on the Moon. Cut the model open, pull its layers apart, look inside with x-ray, or take the guided tour of how it works.

Designs are saved in the browser, so they stay on that computer.

## Run it

Needs Node 22.12 or newer.

```sh
npm install
npm run dev      # development server
npm test         # engine tests
npm run build    # type-check and build to dist/
npm run lint
```

## How it is built

| Folder | Job | May import |
| --- | --- | --- |
| `src/engine` | Tooth geometry, meshing, drivetrain physics. Plain TypeScript, no graphics. | nothing |
| `src/scene` | Draws a machine with three.js. WebGPU, with WebGL 2 as fallback. | `engine`, `state` |
| `src/ui` | React panels. | everything |
| `src/state` | The open machine with its undo history, saved designs, settings and the latest readings. | `engine` |

A machine is plain data (`src/engine/machine.ts`). The engine finds which gears mesh from their positions, works out every ratio and tooth alignment, and reports a jam if the gears fight each other.

- `src/engine/edit.ts` holds every way to change a machine. Each function returns a new machine, which is what makes undo simple.
- `src/engine/checks.ts` finds what is wrong with a machine.
- `src/engine/templates.ts` holds the machines in the library, and `clocks.ts` the watches and clocks. A new one also needs a picture in `src/ui/pictures`.
- `src/engine/clockwork.ts` runs a clock: spring or weight, escapement (`escapement.ts`), and balance or pendulum. The swing is solved exactly, so it stays right in slow motion and at 720 times real speed.
- `src/ui/guide.ts` holds the texts of the guided tours.

Units are millimetres for geometry and SI for everything else.

## Limits of the model

- Spur gears on parallel shafts, and planetary stages with a fixed ring driven at the sun.
- One motor and one load per machine, or one spring or weight for a clock.
- In clocks, the tooth counts, tooth sizes and metals can be changed. The spring, escapement and balance come with each clock.
- Shafts and teeth are rigid. Each mesh keeps 98% of the power it carries, a planetary stage 97%.
- Playback speed slows the picture, not the physics: readings are always real time.
