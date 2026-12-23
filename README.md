# Chronomech

A 3D workshop for gearboxes, watches and clocks that runs in the browser. Drag parts onto the bench, see at once whether they work, then run what you built. Gears have true involute teeth, and every speed, torque and tick comes from a physical model.

- **Build**: start a gearbox, a watch or a wall clock from almost nothing, or open a finished one and change it. Drag gears, springs, weights, pendulums and hands from the tray. Gears snap into mesh, and a clock's escapement finds its own place. One line at the bottom says what to do next, and can do it for you: fix what collides, add a pair of gears, or find the tooth counts that keep time. Every change can be undone.
- **Run**: drive a gearbox with a motor and a brake, or wind a clock, regulate it, speed up time and try it on the Moon. Cut the model open, pull its layers apart, look inside with x-ray, or follow how it works step by step.

Every change is saved in the browser at once, so no way out of a design loses it. Designs stay on that computer, and a finished machine is copied with its first change.

The way back is always an arrow at the top left of what it closes. Escape closes what is on top, and the Back button of the browser goes back one step at a time (`src/ui/navigate.ts`).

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
- `src/engine/build.ts` adds whole assemblies: gear pairs, power sources, regulators and hands. It turns a gearbox into a clock and back, keeps the escapement, hands and dial of a clock fitting as its wheels change (`refit`), and finds tooth counts that keep time (`keepTime`).
- `src/engine/arrange.ts` lays a train out afresh so that nothing collides.
- `src/engine/checks.ts` finds what is wrong with a machine.
- `src/engine/templates.ts` holds the machines in the library, and `clocks.ts` the watches and clocks. A new one also needs a picture in `src/ui/pictures`.
- `src/engine/clockwork.ts` runs a clock: spring or weight, escapement (`escapement.ts`), and balance or pendulum. The swing is solved exactly, so it stays right in slow motion and at 720 times real speed.
- `src/ui/nextStep.ts` decides what the bottom bar suggests while building.
- `src/ui/guide.ts` holds the texts of the guided tours.

Units are millimetres for geometry and SI for everything else.

## Limits of the model

- Spur gears on parallel shafts, and planetary stages with a fixed ring driven at the sun.
- One motor and one load per machine, or one spring or weight for a clock.
- A watch has a lever escapement and a pendulum clock a deadbeat one. Planetary stages do not fit in clocks.
- Shafts and teeth are rigid. Each mesh keeps 98% of the power it carries, a planetary stage 97%.
- Playback speed slows the picture, not the physics: readings are always real time.
