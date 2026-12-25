# Chronomech

A design tool for gearboxes, watch movements, clocks and large machines that runs in the browser. You start from an empty drawing in real millimetres, and place plates, bridges, arbors and gears yourself. What drives what, how fast it turns, what each tooth carries and whether anything collides follows from where the parts are.

- **Three views of one design**: a plan seen from above, a section along the train as watchmakers draw it, and a 3D model that lies flat like a watch on the bench, or stands. A table lists every gear and arbor. The edges between the views can be dragged.
- **Looking inside**: the 3D model can be cut open, its frame made clear or hidden, and its parts coloured by speed or torque.
- **Frame**: round and rectangular plates, and bridges that keep holding their arbors when those move. The main plate of a machine can have walls around it, as a housing.
- **Gears**: spur (involute or watch teeth), helical, ring, bevel, worm and planetary, with their own module, width, material and angle.
- **Other ways to drive**: belts, chains, racks, cranks with a slider, cams, Geneva drives, differentials, shifters, clutches, freewheels and flywheels.
- **Watch and clock parts**: mainspring or weight, lever or deadbeat escapement, tourbillon, hands with their motion work, dial, date, moon phase, power reserve, winding crown and automatic rotor.
- **Large machines**: water wheels, windmill sails, wind rotors, steam engines and millstones, each with a real curve of torque over speed.
- **Layout**: snapping to mesh, grid and alignment, exact X, Y, direction and height, groups, lock, hide, mirror, turn and space out.
- **Find gears**: say how fast it should turn, or how a movement should beat, and get five trains that do it, ready to put on the drawing.
- **Check**: clashes, wrong distances, unlike teeth, arbors without a second bearing, weak teeth, a train that locks, a weak spring, hands that run fast or backwards.
- **Share** (under File): a link that holds the whole design, a video of the 3D model while it runs, or a picture. On a phone, a design opens as a 3D model to turn and to run.
- **Files** (Ctrl or Cmd E): the design itself as a file that opens again, a drawing sheet with title block to print or keep as a PDF, a parts list, DXF outlines, STL bodies, an SVG plan and a picture.

Every change can be undone and is saved at once, in the browser. Published as an artifact on claude.ai, where a page has no storage, it keeps them privately for each person instead (`src/state/remote.ts`). An example is copied with its first change. The steps of a design are kept beside it (`src/state/steps.ts`) and named by comparing versions (`src/engine/changes.ts`), so the history is still there on the next visit.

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

### An address of its own

`dist/` is a set of plain files with relative paths. It runs under any address, without a server program. To give it an address of its own, say where it will be when you build it:

```sh
VITE_HOME=https://example.org/chronomech/ npm run build
```

Then links that are made inside a frame lead there, the preview of a link has its picture (`public/preview.jpg`), and the app works without a network after the first visit (`sw.js`, only there and never in a frame). The page itself always comes from the network when there is one, so nobody is stuck with an old version. `404.html` is for hosts that show such a page. All of this is in `vite.home.ts`.

## How it is built

| Folder | Job | May import |
| --- | --- | --- |
| `src/engine` | The design, tooth geometry, contacts, train and escapement physics. Plain TypeScript, no graphics. | nothing |
| `src/state` | The open design with its undo history, saved designs, the analysis of a design, and the running simulation. | `engine` |
| `src/scene` | The 3D model with three.js. WebGPU, with WebGL 2 as fallback. It draws only when something changes, and keeps shapes that stay the same (`shared.ts`). | `engine`, `state` |
| `src/ui` | The drawings (SVG) and panels, with React. | everything |

A design is plain data (`src/engine/design.ts`). It never says what drives what.

- `compose.ts` holds every way to change a design. Each function returns a new one, which is what makes undo simple. The examples are drawn with the same functions, step by step.
- `contact.ts` finds gears that meet and says why they cannot run together. `train.ts` follows the contacts from the power source, and works out ratio, tooth alignment, torque and speed.
- `frame.ts` works out where arbors end and which plates hold them. `review.ts` finds what is wrong with a design. `join.ts` says why something stands still, and joins it to what turns.
- `regulator.ts` runs a watch or clock. The swing is solved exactly, so it stays right in slow motion and at 600 times real speed.
- `housing.ts` makes the walls around a main plate.
- `unfold.ts` lays out the section, `face.ts` the shape of a gear for both the drawings and the 3D model.
- `finder.ts` finds teeth for a ratio or for a whole movement, and `layTrain.ts` puts such a train where there is room.
- `KITS` in `design.ts` holds the usual sizes for a watch, a clock, a gearbox and a large machine.
- `joint.ts` and `dynamics.ts` hold the physics of everything that turns: rules between speeds (`Joint`), some of which slip or let go, and torques that depend on speed and angle (`Effort`).
- `files/` writes a design out. All drawings are one list of marks in millimetres (`drawing.ts`), which becomes SVG, DXF or PDF, so they always agree. `sheet.ts` lays out the paper, `file.ts` saves a design and checks a file before it is opened. The closed bodies for STL are in `src/scene/print.ts`. A new kind of part is drawn and printed from its `discs`, or from `bodies` if its entry gives them (`shape.ts`).
- `files/link.ts` packs a design into the part of an address after `#`, which never leaves the browser: the text of a design file, compressed, about 2,000 letters for a watch. Links go through the same checks as files, with limits on their size. `src/state/share.ts` opens them and decides between a link and a code, because in a frame nobody can reach the address of the page. A design from a link has no id, like an example, so nothing is saved until it is changed. It stays in the address until then (`navigate.ts`).
- `src/state/video.ts` films the 3D view picture by picture. Machine and camera move by the same small step for each one, so a video is even on any computer. The browser compresses the pictures, and `files/video.ts` writes them as MP4 (H.264) or WebM (VP9). `src/state/loop.ts` finds out when a machine is back where it began, for a video that can play on and on. `src/scene/orbit.ts` is the way of the camera.
- `src/state/files.ts` hands files over: as a download, through the `downloads` capability of a page on claude.ai (a DXF goes there in a ZIP, and so does a video if it is refused as it is), or as text to copy where neither is allowed.

Every part a person can pick is one entry in `TOOLS` (`src/ui/tools.ts`), which makes the toolbar, the library and the search. Commands for the search are in `src/ui/commands.ts`. Any label in a panel that `termFor` knows is underlined with dots and explained in a note (`src/ui/Hint.tsx`).

### Adding a kind of part

1. `src/engine/parts/<kind>.ts` says what it is: its fields, size, joints, efforts, checks, panel and its button. Add the type to the `Part` union in `design.ts` and the entry to `PARTS` in `parts/index.ts`.
2. `src/scene/parts/<kind>.ts` builds it as a solid. Add it to `BUILDERS`.
3. `src/ui/parts/` draws it for the plan and the section. Add it to `DRAWINGS`, and its picture to `Icon.tsx`.

4. Say what it is in plain words in `src/ui/words/parts.ts`, and add a small mechanism that shows it at work to `src/engine/examples/demos.ts`. Technical names of lines in its panel get an entry in `src/ui/words/terms.ts`, or go on the list of plain ones in `test/words.test.ts`.

The list of all tools, the search, undo, files, the parts list, DXF and STL then know it. The types and the test of the words name any step that is left out.

### Examples

`src/engine/examples/` draws each machine of the gallery with the steps that a person takes. Every one also has a test that builds it from clicks and panel fields alone (`test/*byhand.test.ts`, with the tools in `test/hand.ts`).

Geometry is in millimetres and torque in N·m. Heights count from the underside of the main plate.

## Limits of the model

- One escapement in a train. Several motors can share one.
- Bevel gears meet at a right angle, and worms cross at one.
- Tooth strength is bending only, by the Lewis formula with handbook values. It is a first check, not a certificate.
- Arbors, plates and teeth are rigid. A spur mesh keeps 98% of the power it carries, a planetary stage 97%, and a worm what its thread angle allows.
- Playback speed slows the picture of a gearbox, not its physics.
- The wheels between a rotor and the mainspring, before a power reserve hand and before a moon disc are counted but not drawn. The rotor turns as much as it would on an average wrist.
- The governor of a steam engine is a range of speeds, not a mechanism. The stone under a mill is drawn by itself and is not a part.
- A video has no sound, and it is made at the speed of the screen at best. A browser that cannot compress single pictures films in real time instead, and then a slow computer leaves some out. A loop is only offered when every arbor is back after whole turns within 20 seconds, so a watch has none.
- A phone shows a design and runs it. Building needs a larger screen.
- The pull of a belt or chain does not bend its arbors yet.
