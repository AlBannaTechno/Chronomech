# Chronomech

A 3D gear machine simulator that runs in the browser. Gears have true involute teeth, and every speed and torque on screen comes from a physical model of the drivetrain.

The first machine is a three-stage 60:1 reduction drive: a motor at up to 6000 rpm turning a braked output shaft.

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
| `src/state` | What the user has set, and the latest readings. | `engine` types |

A machine is plain data (`src/engine/machine.ts`). To add one, describe its shafts and gears as in `src/engine/machines/reductionDrive.ts`. The engine finds which gears mesh from their positions, works out every ratio and tooth alignment, and reports a jam if the gears fight each other.

Units are millimetres for geometry and SI for everything else.

## Limits of the model

- Spur gears on parallel shafts only.
- Shafts and teeth are rigid. Each mesh keeps 98% of the power it carries.
- Playback speed slows the picture, not the physics: readings are always real time.
