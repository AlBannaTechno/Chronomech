# Chronomech

A design tool for gearboxes, watch movements, clocks and large machines that runs in the browser. You start from an empty drawing in real millimetres, and place plates, bridges, arbors and gears yourself. What drives what, how fast it turns, what each tooth carries and whether anything collides follows from where the parts are.

- **Three views of one design**: a plan seen from above, a section along the train as watchmakers draw it, and a 3D model that lies flat like a watch on the bench, or stands. A table lists every gear and arbor. The edges between the views can be dragged.
- **Looking inside**: the 3D model can be cut open, its frame made clear or hidden, and its parts coloured by speed or torque.
- **Frame**: round and rectangular plates, and bridges that keep holding their arbors when those move. The main plate of a machine can have walls around it, as a housing.
- **Gears**: spur (involute or watch teeth), helical, ring, bevel, worm and planetary, with their own module, width, material and angle.
- **Watch and clock parts**: mainspring or weight, lever or deadbeat escapement, hands with their motion work, dial.
- **Layout**: snapping to mesh, grid and alignment, exact X, Y, direction and height, groups, lock, hide, mirror, turn and space out.
- **Find gears**: say how fast it should turn, or how a movement should beat, and get five trains that do it, ready to put on the drawing.
- **Check**: clashes, wrong distances, unlike teeth, arbors without a second bearing, weak teeth, a train that locks, a weak spring, hands that run fast or backwards.
- **Files** (Ctrl or Cmd E): the design itself as a file that opens again, a drawing sheet with title block to print or keep as a PDF, a parts list, DXF outlines, STL bodies, an SVG plan and a picture.

Every change can be undone and is saved at once, in the browser. Published as an artifact on claude.ai, where a page has no storage, it keeps them privately for each person instead (`src/state/remote.ts`). An example is copied with its first change.

The toolbar shows the usual parts. The rest is one click away under More parts, and `/` or Ctrl K finds any part, command or named thing by plain words. Speed, torque and power show as graphs on request.

Escape goes back one step at a time: tool, selection, single view. Home is always at the top left, and the Back button of the browser does the same (`src/ui/navigate.ts`).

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
| `src/engine` | The design, tooth geometry, contacts, train and escapement physics. Plain TypeScript, no graphics. | nothing |
| `src/state` | The open design with its undo history, saved designs, the analysis of a design, and the running simulation. | `engine` |
| `src/scene` | The 3D model with three.js. WebGPU, with WebGL 2 as fallback. It draws only when something changes, and keeps shapes that stay the same (`shared.ts`). | `engine`, `state` |
| `src/ui` | The drawings (SVG) and panels, with React. | everything |

A design is plain data (`src/engine/design.ts`). It never says what drives what.

- `compose.ts` holds every way to change a design. Each function returns a new one, which is what makes undo simple. The examples (`examples.ts`) are drawn with the same functions, step by step.
- `contact.ts` finds gears that meet and says why they cannot run together. `train.ts` follows the contacts from the power source, and works out ratio, tooth alignment, torque and speed.
- `frame.ts` works out where arbors end and which plates hold them. `review.ts` finds what is wrong with a design.
- `regulator.ts` runs a watch or clock. The swing is solved exactly, so it stays right in slow motion and at 600 times real speed.
- `housing.ts` makes the walls around a main plate.
- `unfold.ts` lays out the section, `face.ts` the shape of a gear for both the drawings and the 3D model.
- `finder.ts` finds teeth for a ratio or for a whole movement, and `layTrain.ts` puts such a train where there is room.
- `KITS` in `design.ts` holds the usual sizes for a watch, a clock, a gearbox and a large machine.

Every part a person can pick is one entry in `TOOLS` (`src/ui/tools.ts`), which makes the toolbar, the library and the search. Commands for the search are in `src/ui/commands.ts`.
- `files/` writes a design out. All drawings are one list of marks in millimetres (`drawing.ts`), which becomes SVG, DXF or PDF, so they always agree. `sheet.ts` lays out the paper, `file.ts` saves a design and checks a file before it is opened. The closed bodies for STL are in `src/scene/print.ts`. A new kind of part is drawn and printed from its `discs`, or from `bodies` if its entry gives them (`shape.ts`).
- `src/state/files.ts` hands files over: as a download, through the `downloads` capability of a page on claude.ai (a DXF goes there in a ZIP), or as text to copy where neither is allowed.

Geometry is in millimetres and torque in N·m. Heights count from the underside of the main plate.

## Limits of the model

- One power source, one escapement and one planetary ring fixed to the frame per stage.
- Bevel gears meet at a right angle, and worms cross at one.
- Tooth strength is bending only, by the Lewis formula with handbook values. It is a first check, not a certificate.
- Arbors, plates and teeth are rigid. A spur mesh keeps 98% of the power it carries, a planetary stage 97%, and a worm what its thread angle allows.
- Playback speed slows the picture of a gearbox, not its physics.
