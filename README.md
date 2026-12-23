# Chronomech

A 3D gear machine simulator that runs in the browser. Gears have true involute teeth, and every speed and torque on screen comes from a physical model of the drivetrain.

Two modes:

- **Design**: start from a small gearbox, a three-stage 60:1 drive or a planetary gearhead. Drag gears until they snap into mesh, change teeth, sizes and layers, and add gears on the same shaft or planetary stages. Overlaps, jams and gaps in the train are pointed out as you work. Every change can be undone.
- **Run**: turn the motor and the brake load up or down, slow the picture, separate the layers or look inside with x-ray.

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
- `src/engine/templates.ts` holds the starting points. To add one, describe its shafts and gears there.

Units are millimetres for geometry and SI for everything else.

## Limits of the model

- Spur gears on parallel shafts, and planetary stages with a fixed ring driven at the sun.
- One motor and one load per machine.
- Shafts and teeth are rigid. Each mesh keeps 98% of the power it carries, a planetary stage 97%.
- Playback speed slows the picture, not the physics: readings are always real time.
