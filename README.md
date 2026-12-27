# Chronomech

A design tool for gearboxes, watch movements, clocks and large machines that runs in the browser. You start from an empty drawing in real millimetres, and place plates, bridges, arbors and gears yourself. What drives what, how fast it turns, what each tooth carries and whether anything collides follows from where the parts are.

- **Three views of one design**: a plan seen from above, a section along the train as watchmakers draw it, and a 3D model that lies flat like a watch on the bench, or stands. A table lists every gear and arbor. The edges between the views can be dragged.
- **Building in 3D**: what is selected in the 3D view has two handles. The round one moves it in the plane of the plates, with the snapping, meshing and followers of the plan. The one above it lifts or lowers a gear, a plate or a lying arbor, and says how many millimetres. A drag that starts anywhere else turns the view, and Escape puts everything back. With a tool in hand, what a click would place is shown at the pointer, on its own level.
- **Looking inside**: the 3D model can be cut open, its frame made clear or hidden, and its parts coloured by speed, torque or strength.
- **Frame**: round and rectangular plates, and bridges that keep holding their arbors when those move. The main plate of a machine can have walls around it, as a housing.
- **Plates or an open frame, flat or on a base**: any plate can also be built as an open frame, with bars only from one bearing to the next, so that all wheels are seen. The bars follow by themselves. With nothing selected, "How it is built" turns the whole design from one to the other, and lays it flat, stands it up or puts it on a base with legs. The gears stay where they are.
- **Dials and cases**: a dial is a closed disc or an open ring, with bars or Roman numerals, and a bridge can become a slim arm. In a watch the dial goes behind the plate or over the wheels, and one click puts the movement in a case for the pocket or the wrist, with a crown, a bow or a strap. A case is as large as its movement. A clock with a pendulum gets a board behind it on its base.
- **Nothing hangs in the air**: the main plate comes with the first part and grows under whatever is placed or moved past its edge. What no plate or bridge holds neither turns nor drives, is marked red, and gets a button that puts a plate under it.
- **Gears**: spur (involute or watch teeth), helical, ring, bevel, worm and planetary, with their own module, width, material and angle.
- **Other ways to drive**: belts, chains, racks, cranks with a slider, cams, Geneva drives, differentials, shifters, clutches, freewheels and flywheels.
- **Watch and clock parts**: mainspring or weight, lever or deadbeat escapement, tourbillon, hands with their motion work, dial, date, moon phase, power reserve, winding crown and automatic rotor.
- **Winding and setting**: the crown turns both ways in its panel. Pushed in, it winds the mainspring. Pulled out, it moves the hands and the date while the movement keeps running. Any watch or clock with hands can also be set by typing a time.
- **Wheels inside of parts**: the wheels between the crown and the hands, below a rotor, before a power reserve hand and before a moon disc are real wheels in every view and in the files. They find a free place by themselves.
- **More watch and clock functions**: a chronograph with start, stop and reset, an alarm with a hand to set, striking works that sound the hours and quarters on up to five bells, a minute repeater that tells the time when it is asked, and a perpetual calendar that is right until 2100. Each sits on the arbor that turns at the right speed, says so when it does not, and offers to move there.
- **Large machines**: water wheels, windmill sails, wind rotors, steam engines and millstones, each with a real curve of torque over speed.
- **Trains on rails**: wheels with a crank pin, coupling rods that make several axles turn as one, a steam engine whose piston pushes a wheel through its rod, with the small rods that move its valve, a boiler with a cab, and a train to pull, uphill too. A design that stands on such wheels gets rails under it and shows its speed over the ground.
- **Planetarium**: planet arms on nested pipes, each measured against the true period of its planet, in degrees a year. One button cuts all gears from the shaft beside them, and a second shaft for the far planets.
- **Robot joints**: strain wave drives, cycloidal reducers, and arms with a weight that pulls more the further out it stands.
- **Governors**: two spinning balls that close the valve of a steam engine, a motor or a water wheel. Droop and hunting follow from their weights, the oil that damps them and the flywheel.
- **Handles on the thing itself**: whatever is selected can be stretched, slid along its shaft, made larger, wider or thicker by dragging, in the plan and in 3D. A gear counts its teeth while its rim is pulled. A click on a handle opens its numbers. Changing the teeth of one gear keeps the rest in mesh: where two shafts share several pairs, its mate gives the teeth that it takes.
- **Quick actions**: a small bar beside what is selected has the settings that are changed most, and on an arbor a button that adds a gear with the teeth its neighbour needs. A right click, or the dots on the bar, opens everything else that can be done with it. Keys: + and − for teeth or size, arrows to move or slide, H to hide, L to lock, C to centre.
- **Layout**: snapping to mesh, grid and alignment, exact X, Y, direction and height, groups, lock, hide, mirror, turn and space out.
- **Find gears**: say how fast it should turn, or how a movement should beat, and get five trains that do it, ready to put on the drawing.
- **Strength**: what gives way first and after how long, for teeth, arbors and bearings, by the hours it runs each day. Buttons for a better metal, a wider gear, a larger module or a thicker arbor have been worked out again before they are offered, and name the life they lead to.
- **Say what you want**: type a sentence such as "a wall clock that runs 8 days" and get a complete design that runs, to change like any other. It shows what it understood, what it chose by itself and how the result performs, and makes it again after a change.
- **Check**: clashes, wrong distances, unlike teeth, arbors without a second bearing, weak teeth, a train that locks, a weak spring, hands that run fast or backwards.
- **Share** (under File): a link that holds the whole design, a video of the 3D model while it runs, or a picture. On a phone, a design opens as a 3D model to turn and to run.
- **Files** (Ctrl or Cmd E): the design itself as a file that opens again, a drawing sheet with title block to print or keep as a PDF, a parts list, DXF outlines, STL bodies, an SVG plan and a picture.

Every change can be undone and is saved at once, in the browser. Published as an artifact on claude.ai, where a page has no storage, it keeps them privately for each person instead (`src/state/remote.ts`). An example is copied with its first change. The steps of a design are kept beside it (`src/state/steps.ts`) and named by comparing versions (`src/engine/changes.ts`), so the history is still there on the next visit.

- **Every step is kept**: there is no limit to the history of a design. What is changed after going back does not throw the later steps away, they stay in the list. Copies and saved files take the history along. It is stored in the browser's database (`src/state/shelf.ts`), apart from the designs, because it can grow large.
- **Playing**: any design can be played from its first step, with a hand that shows each click, tool and number, at half to eight times the speed, and from any step on. Every example opens with the steps that it was built with, and "See it built" on the start page plays them, one or all.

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

### On Vercel, behind a password

`vercel.json` says how Vercel builds the app, and `middleware.ts` is the door: it runs on the server ahead of every file, so nothing of the app is sent before the password is given. Set two variables in the settings of the Vercel project, never in the code: `APP_PASSWORD`, and `APP_SECRET`, a long random text that signs the cookie (`openssl rand -hex 32`). Without them the door stays shut. A new password asks everybody again after the next deployment. To open the app to everyone, delete `middleware.ts` and `VITE_LOCKED=1` in `vercel.json`.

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
- `parts/works.ts` holds what a mechanism of many flat pieces is made of (`Flat`). A part that gives its `flats` is drawn in the plan and the section, built in 3D, printed and checked for clashes from that one list.
- `support.ts` says what holds what (`supportOf`) and puts the main plate under what is new or was moved (`grounded`). The store does that with every change, and drags do it while they last. `withFloor` lays the plate before the first part is placed. A `Train` leaves out the arbors it is given as `adrift`: the analysis and the simulation hand them over, and whoever only asks what is joined to what does not. The small mechanisms in the library need no frame.
- `regulator.ts` runs a watch or clock. The swing is solved exactly, so it stays right in slow motion and at 600 times real speed.
- `inner.ts` holds the wheels inside of parts. They are not saved: they follow from the design, one part after the other, each in the room that is left (`parts/inner.ts` finds it, `keyless.ts`, `winder.ts`, `gauge.ts` and `moon.ts` lay them out). `discsOf` leaves them out, so nothing makes room for them, and `allDiscs` counts them in, for clashes and the pointer. `setting.ts` knows which wheels slip and which go along when the hands are set.
- `strength.ts` puts the full load on every tooth, arbor and bearing, and `strong/` rates them: `metals.ts` (what each material bears, with sources), `teeth.ts` (ISO 6336 and AGMA 2001 in short), `worm.ts` (DIN 3996 in short), `shaft.ts` (bending, twisting and fatigue after Shigley), `bearing.ts` (ISO 281 for balls, pressure and wear for holes), `life.ts` (the same in words) and `improve.ts` (changes that help). It runs once for each version of a design, and `test/strength.test.ts` holds it to worked examples from textbooks.
- `src/engine/handles.ts` says which handles a thing has, where they sit and what a pull does (`handlesOf`). For parts it tries the numbers of their `fields`: one that makes the part reach further gets a handle at the rim, one that makes it thicker a handle at the side. A new kind of part therefore has handles without a word about them. `src/ui/Grips.tsx` draws them for the plan and the 3D view, `src/ui/Quick.tsx` has the bar and the cards, `src/ui/Menu.tsx` the menu.
- `src/ui/moving.ts` holds the drags that the plan, the section and the 3D view share: sideways with `moveTo`, up and down with `raiseBy`. `src/ui/place.ts` holds what a click with a tool does (`placeAt`) and what it would add (`comingAt`), for the plan and the 3D view alike. `src/ui/Hands.tsx` draws the handles over the 3D view.
- While something is dragged, `DesignView.follow` moves what is built already and only makes again what has another shape. The whole model is built anew when the drag ends. A builder has to put its objects in place with `mount`, `fix` or `model.add`, so that they can be moved. `test/moving.test.ts` compares both ways.
- `Batch.ts` draws all metal of a model in one go. The model stays a tree of bodies, to be moved, coloured and picked, and a table on the graphics card holds where each of them is and how it looks. Only what bends, dials and outlines are drawn by themselves. Shadows are drawn again only when more than the camera has moved, and `sharpness.ts` gives a slow machine fewer dots for as long as that helps.
- `stage.ts` keeps the one 3D view of the app. It is loaded and warmed up while the start screen is open, and moves into the page when a design is opened. Nothing that the start screen needs may import three.js, or its download doubles. `src/ui/Loading.tsx` and `index.html` share the gears that turn meanwhile.
- `src/ui/Side.tsx` puts the side panels away and brings them back. The choice is kept in `state/panels.ts`.
- `src/ui/painter.ts` paints the plan on a canvas while a machine runs, from the same SVG that is shown while it stands still. What it cannot paint stays SVG. Nothing may ask the page for a size with every picture (`clientWidth` and the like), because the browser then works out all drawings first.
- `src/state/readings.ts` holds what a running machine shows, several times a second. It is apart from the other state, so that only the labels that show it are drawn again.
- `pendulum.ts` says where a pendulum hangs: behind the back plate, on the arbor of the anchor, clear of all wheels.
- `housing.ts` makes the walls around a main plate.
- `openframe.ts` works out an open frame (`Plate.open`) from what it holds: bars, posts and the hoops around planetary stages. `outlineOf` gives the edge of any plate, solid or open, and everything that draws, prints or weighs a plate asks it. `merge.ts` melts bars and discs into one edge with round corners. `case.ts` says where the case of a watch is and what sits on it (`caseOf`, `fittingsOf`), and `faceAs` in `compose.ts` takes the dial, the hands and the wheels between them to the other side. `base.ts` says where the base and its legs are (`standOf`), and `build.ts` switches a whole design (`buildAs`, `seatAs`) and has the words of those buttons.
- `typing.ts` says what comes of typing into a line of a panel (`typeIn`), and which line somebody must have typed into between two versions (`typedBetween`). The examples are built with the one, and the player shows a design that was built by hand with the other.
- `unfold.ts` lays out the section, `face.ts` the shape of a gear for both the drawings and the 3D model.
- `finder.ts` finds teeth for a ratio or for a whole movement, and `layTrain.ts` puts such a train where there is room.
- `parts/rails.ts` says what stands on rails: the track under a design (`railsOf`), which arbors roll (`rollersOf`), how fast (`rolling`), and in which layers wheels, rods and engines hang outside the frame (`layersOf`). `parts/valvegear.ts` has the joints of the valve gear, for the plan and the 3D view alike.
- `orrery.ts` finds the two gears that give a planet its period between two fixed arbors, and cuts those for a whole planetarium.
- `helper/` turns a sentence into a design, without any service. `read.ts` makes a `Wish` out of plain English, with the words in `words.ts` and numbers and typing errors in `sentence.ts`. `wish.ts` fills in what was left open. `build.ts` hands it to `timepiece.ts`, `gearbox.ts` or `mill.ts`, which try one plan after the other until the review finds nothing to correct, and gives up single wishes when nothing fits. It never hands out a design with an error or one that stands still. `lines.ts` lists a wish as fields.
- `src/state/helper.ts` opens what was made. Where the page runs on claude.ai with the `sample` capability, a button can hand a sentence that was not understood to Claude (`helper/ask.ts`). Only the sentence is sent, and the answer is checked like any data from outside.
- `KITS` in `design.ts` holds the usual sizes for a watch, a clock, a gearbox and a large machine.
- `joint.ts` and `dynamics.ts` hold the physics of everything that turns: rules between speeds (`Joint`), some of which slip or let go, and torques that depend on speed and angle (`Effort`). A part with something that moves by its own law, like the balls of a governor, keeps that in `own` and moves it in `after`.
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

A part that needs wheels of its own gives them with `inner` in its entry. The drawings, the 3D model, the check and the files then know them.

A part that is started, goes off or strikes has an `act` in its entry. What it remembers while it runs lives in the simulation (`src/state/acts.ts`), so pressing its buttons is no step in the history and nothing of it is saved. Everything else about it follows from how far its arbor has come, which keeps it right at every playback speed.

The list of all tools, the search, undo, files, the parts list, DXF and STL then know it. The types and the test of the words name any step that is left out.

### Examples

`src/engine/examples/` draws each machine of the gallery with the steps that a person takes. Every one also has a test that builds it from clicks and panel fields alone (`src/engine/examples/builds/`, checked by `test/builds.test.ts`), and that build is what "See it built" plays.

`src/first/` keeps the first five machines (pocket watch, wristwatch, wall clock, reduction gearbox and planetary gearhead) in the full 3D view that they were made with: cases, dials, stands, x-ray, section, layers and a guided tour. It has its own small engine, scene and panels, is loaded only when one of the five is opened, and lives inside a root of its own (`ui/Own.tsx`), so that its styles and those of the workshop never meet. `src/engine/examples/first.ts` draws the same five as designs, which is what "Change it in the workshop" opens. The gearbox and the gearhead stand there in the same open frame on a base. Both also stay in the gallery with plates. The two watches have their open dials and cases there, and the wall clock its open dial and its board.

Geometry is in millimetres and torque in N·m. Heights count from the underside of the main plate.

### The full 3D page of any design

The button "Full 3D" shows the design that is open in the whole window, with the tools of the first five machines. It is `src/show/`, loaded when it is first opened. It takes the styles and small controls of `src/first/`, but shows the model of the workshop: `scene/stage.ts` moves the one `Viewport` there and back, so nothing is built twice and the picture is always the design as it is now. `state/show.ts` opens and closes it, and gives the workshop back its selection, view and speed. Nothing there changes the design. What is tried out, such as less power or more load, is a `Trial` (`engine/trial.ts`) that only the simulation knows.

`engine/spine.ts` finds the way of the power from what drives to what is driven, for the band, the colours and the order of the parts. `show/story.ts` writes the text and the tour from the design itself. A new kind of part works there without anything else. Only a part that is mostly air may want its dot in another place, in `show/dots.ts`. `test/show.test.ts` goes through every example.

### Building and playing an example

- `src/engine/hand.ts` says what a click with a tool does. The app and the builds of the examples both use it, so a build cannot do anything that a person could not.
- `src/engine/examples/maker.ts` (`Maker`) builds an example: clicks at whole pixels, a grid that snaps, one line of a panel at a time, and only values that the panel offers. It keeps every version with what was done for it (`steps.ts`). `chapter(title, text)` says what the next steps are about.
- A new example needs its build in `src/engine/examples/builds/`, given to `example(...)` in `examples/index.ts`. `test/builds.test.ts` then checks that it begins with an empty sheet and ends as the example.
- `src/state/beats.ts` puts steps together to what somebody does in one go, and says it in words. For designs of one's own, where only the versions are known, it works out what was done. `src/state/player.ts` plays the beats, `src/ui/Player.tsx` shows the bar and the hand, and `src/ui/find.ts` finds what the hand goes to.

## Limits of the model

- The helper makes watches and clocks (also with chimes, an alarm, a stopwatch or a perpetual calendar), gearboxes, water mills and windmills, and reads English only. Gearboxes have one input, one output and one speed. Tower clocks, steam engines and the other machines are in the gallery.
- A watch that is asked to run very long gets a mainspring stronger than a real one of that size. The helper says so, and how much wider its barrel would have to be.
- Without anything that drives it, only the first train is turned, by hand. What a clutch lets go runs down within seconds, because its bearings slow it. How long that takes is a guess, the same for every size. Something that is taken out of its train by hand stops at once.
- An arbor counts as held when one plate or bridge holds it. One that is held at one end only gets a warning.
- Open frames are not rated, and the section shows them as solid plates. The base and the case are not in the section. The crown on a case is only for show, until a Winding crown is added. Walls around a machine need a solid main plate.
- One escapement in a train. Several motors can share one.
- Bevel gears meet at a right angle, and worms cross at one.
- Strength is a first check with handbook values for a usual batch of each metal, not a certificate. Wear in practice is easily three times more or less than what it says. It counts every hour as one at full load, and aims at ten years of use.
- Teeth are rated for bending, crumbling faces and wear. Scuffing, which depends on the oil, is left out, and so is dirt in a clock. A worm wheel counts as cut to wrap around its worm, also when it is drawn as a plain gear.
- Not rated: the gears inside a differential, the wheels inside of watch parts, strain wave and cycloidal drives beyond what their panels say, racks, belts and chains themselves, cams, Geneva drives, sliders, plates, screws and keys. In a gear shifter only the gear chosen now carries a load.
- Belts and chains bend their arbors by their pull. The weight of the gears, and the forces of a slider, cam or rack do not. Arbors are taken as equally thick all along, also in a watch, where the pivots are thinner.
- How far an arbor bends is shown, but it does not change how the teeth meet and is not judged. Otherwise arbors, plates and teeth are rigid. A spur mesh keeps 98% of the power it carries, a planetary stage 97%, and a worm what its thread angle allows.
- Playback speed slows the picture of a gearbox, not its physics.
- The wheels inside of parts look for a free place, but nothing makes way for them, and they need no bridge: their pins end in the nearest plate, if there is one. Without room they are left out. The part works as before, its panel says so and offers to make room.
- The rotor winds as much as it would on an average wrist. On the screen it swings more than that, so its reversing wheels are livelier than the slow wheels after them. The clicks inside of the reversing wheels are not drawn.
- One side of the differential before a power reserve hand turns against the winding. The wheel that turns it round is not drawn.
- The sliding pinion of a crown is pulled out with the stem. In a real watch a lever and a yoke, which are not drawn, push it the other way. Setting the hands never stops the balance, and the seconds hand goes on as it was. Only "Set them to the time now" moves it too: it is pressed onto its arbor, and pushed around there.
- A chronograph, an alarm, striking works, a repeater and a perpetual calendar take no torque from the movement. The springs that drive hammers and repeaters are counted as always wound, and most of them are not drawn.
- Striking takes as long as it does in life, however fast the playback is. When there is no time for all blows, they come faster and some are not heard, but the count stays right. Two blows closer together than 0.06 seconds are heard as one.
- An alarm rings twice a day, because a dial with 12 hours cannot tell morning from evening. A count wheel counts on by itself, so it can get out of step with the hands, as a real one does. A button brings it back.
- The perpetual calendar follows a wheel with 48 months, so it takes 2100 for a leap year. It jumps within two seconds after midnight. Setting it moves all discs at once, where a real one has a button for each.
- A steam engine without a governor on its train keeps its speed within a set range, as if one were inside. With one, the balls alone hold it. They act on the push at once, without the steam that is still in the chest, and only on steam engines, motors and water wheels. Their weight on the shaft is counted as if they stood still at the middle of their way. The rod to the valve is drawn for steam engines only.
- A locomotive has no springs, brakes or curves, and its wheels never slip. The panel says when the engines could push harder than the wheels can hold. The boiler never runs out of steam: the pressure is set at the engine. The valve gear moves as a real one does, but the push follows from the cut-off that is typed, not from the drawn rods. The train behind the hook is a weight and is not drawn.
- Whether a governor hunts is judged by the rule of Vyshnegradsky, which leaves out the uneven push of a crank. The simulation has it.
- Planets go around in circles at their mean speed. Sizes and distances are chosen to look right, not to scale. The Earth does not spin or lean, and the wheel that stands still under the Moon is drawn without what holds it. On paper and in files all planets stand in one line, and their balls are made of thin steps.
- Strain wave and cycloidal drives lose what catalogues give as typical. The stress in the thin cup is a simple bending formula, and the teeth of both drives are taken to be stiff.
- Arbors do not travel, so a robot arm has one joint. An elbow at the end of an arm is not possible yet.
- The stone under a mill is drawn by itself and is not a part.
- In the 3D view, plates are placed in their usual size, and bridges, feet of bridges and measuring stay in the plan. Heights cannot be dragged when one looks straight along the arbors, nor places when one looks along the plates. One thing at a time can be lifted. What sits on a lying arbor moves with that arbor, and along it only by its panel. During a drag the teeth keep the angle they had, and mesh when it ends.
- A video has no sound, and it is made at the speed of the screen at best. A browser that cannot compress single pictures films in real time instead, and then a slow computer leaves some out. A loop is only offered when every arbor is back after whole turns within 20 seconds, so a watch has none.
- A phone shows a design and runs it. Building needs a larger screen.
