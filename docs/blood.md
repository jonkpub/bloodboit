# Humanoit in Blood

Bloodboit is a partial port of Humanoit. The native `humanoit` executable can create,
inspect and edit local projects without Node, a GPU, or a character package.
The existing browser editor and Companion use the Blood engine compiled to
WebAssembly. They still use JavaScript for host integration and parts of the
application, including rendering and access to browser storage. The release
website and its published installers are separate from this checkout.

## Build

Use [Blood 0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26)
with its matching standard library and Clang 16 or newer. Building the
WebAssembly engine also requires LLVM’s `wasm-ld`.
The compiler and linker must be on `PATH`, or set `BLOOD_CC` and
`BLOOD_WASM_LD` to the corresponding executables. On macOS the linker is
distributed separately from Apple's Clang. The web toolchain needs Node
22.12 or newer.

If a newer compiler reports a minimum checkout pin, select the installed
compiler for this project only. For example, in a POSIX shell use
`export BLOOD_TOOLCHAIN=0.0.26` before these commands. Use a separate
shell for Bloodshot, which has its own compiler pin.

Run these commands at the repository root:

```sh
blood --version
blood pkg fetch
blood --frozen check
blood --frozen test --all-reaching --engine native
blood --frozen lint
blood --frozen build humanoit.cli.main -o output/humanoit
```

For the web application and the public integration tests:

```sh
npm ci
npm run build:blood
npm run test:public
npm run packages:audit -- --source-only
npm run build
npm run packages:audit
npm run licenses:check
```

`build:blood` builds the CLI, the [native MCP server](#native-mcp-server)
and `output/blood/humanoit.wasm`. Rebuild
after editing the Blood sources. A missing engine will prevent initialization.
Serve `.wasm` as `application/wasm`. The app loads the module on the main
thread and in workers. Node loads it from a file URL. `npm run build`
produces a local web artifact in `dist/`. See [local setup](local-setup.md)
for licensed character data and [Companion](companion.md) before staging
a local release with `build:web`.

## Standalone hands

[Hand Studio](hands.md) and `output/humanoit hand` create and edit hands
independently of character packages. The CLI accepts a `.hand.json` recipe
or a generated GLB with embedded controls. Use `hand bundle` for Blood
source, a Bloodshot 3D film, a posed GLB, a timeline and a PNG in one ZIP.
Use `hand animate IN PRESET NAME.zip` for an animated GLB, editable Blood
source and a native film. `shot IN.glb NAME.zip` builds a film from an
existing character, skin or rigid model. Append `--wav take.wav` to include
a local 48 kHz recording. See [Bloodshot films and actors](bloodshot.md).
The native and browser paths call the same [library](../blood/hands/).
The [character editor](../src/extremities/) uses Blood for mirrored digit
rotations, wrist support, fitted landmarks, detail deformation, nail seating,
skin and vein shader generation, and portable hand and foot identities.

For [drawing alignment](../blood/handalign/), the browser samples the
registered view at the levels requested by Blood. Scanline runs, grayscale
ink, mesh coordinates and solver columns cross the WebAssembly boundary in
typed arrays. Blood extracts hand profiles and crops, selects the arm
triangles, scores projected silhouettes, solves bounded fitting steps and
tests for crossings or folds. The host still drives the camera, pose callbacks,
progress, cancellation and adaptive searches.

## Work with local files

```sh
output/humanoit new before.humanoit neutral 'First study'
output/humanoit inspect before.humanoit
output/humanoit edit before.humanoit after.humanoit \
  --pin 0 175 --age 45 --scale 1.1 --pose stride --rotate head 0 10 0
output/humanoit document after.humanoit
output/humanoit paths
output/humanoit invoke editor.controls '{"engine":"momentum"}'
output/humanoit --help
```

Writes use exclusive creation. Choose a fresh name for every output. Edits
retain unknown fields, library data and embedded attachments. Undo and redo
apply to changes in the current command. `inspect` checks the project
container, sizes, references and selected control fields. It cannot establish
that an installed renderer or a licensed character package can load every
asset. `check-glb` checks the GLB header and JSON chunk bounds only.

The CLI and browser share a [command router](../blood/commands/dispatch.blood).
For example, the following asks how one undo operation changes the history
counts. It does not open a project.

```sh
output/humanoit invoke workspace.timeline '{"action":"undo","undo":1,"redo":0}'
```

```json
{"undo":0,"redo":1,"evict":false,"backward":true}
```

The equivalent editor call is `request('workspace.timeline', {action:'undo', undo:1, redo:0})`
from `src/blood.js`. The CLI also accepts a single JSON value on standard input
when the argument is omitted. The command router rejects unknown operations
and inputs larger than 32,000,000 bytes. Performance-sensitive mesh operations
use the typed WebAssembly exports directly.

## Skin and expression maps

`humanoit.skin` supplies the control schema, pigment response, tone matching,
procedural maps and expression weights. The material adapter allocates
Three.js textures and uniforms. Each figure binds its own facial channels;
baking a posed atlas leaves the live inspector on the current frame.

```sh
output/humanoit invoke skin.swatch '{"warmth":0.51,"depth":0.4}'
output/humanoit invoke skin.estimate '{"target":"#c88e6c"}'
output/humanoit invoke skin.capture '{"skin":{"skin":"#c88e6c","skinMotionColor":75},"library":[]}'
```

`skin.capture` returns the portable settings. Store those under `skin` in
a `humanoit-skin-1` document. To validate and reopen it, call `skin.file`
with `format`, `skin` and `library` (the available sample IDs, or `[]`
for procedural skin). The reader also accepts `forma-skin-1`. An invalid
document returns an `error` field. Use standard input for large documents;
skin requests are limited to 2,000,000 bytes, including any inline neutral
face or lip map. Reference photos, project attachments and diagnostic
switches stay outside the exported settings.

[Public tests](../tests/platform/blood-skin.test.mjs) compare the native
CLI and the editor engine. With Chromium available, test the color picker,
texture layers and shaders offline after building WebAssembly:

```sh
SKIN_BROWSER=1 node --test tests/skin-identity.test.mjs tests/skin-motion.test.mjs
```

## Native MCP server

`npm run build:mcp` builds `output/humanoit-mcp`. Use the usual **AI
assistant (MCP)** instructions in the editor. Existing client configurations
still point to `mcp/server.mjs` with the editor origin and optional
`--profile` argument. Keep that entry point: the Blood process expects a
private stream of events from the Node host.

Blood handles MCP requests, tool and resource discovery, pairing, saved
profiles and the connection state. Node supplies the WebSocket listener,
timers and schema checks. The editor still grants permissions.

| `HUMANOIT_MCP_ENGINE` | Behavior |
| --- | --- |
| `auto` (default) | Use the local Blood executable when present. A missing executable selects the bundled SDK. |
| `native` | Require the Blood executable. |
| `sdk` | Use the SDK implementation for compatibility testing. |

A broken executable fails visibly in automatic mode. Local Apple silicon
Companion builds include the native executable when built on Apple silicon
with the binary present. The macOS packager checks its architecture. Intel
Mac, Windows and hosted command-line bundles keep the portable SDK. Building
from source does not update an already installed Companion.

```sh
npm run build:blood
node --test tests/platform/blood-mcp.test.mjs tests/companion/package.test.mjs
```

These tests use a synthetic loopback editor, a temporary profile and a
staged copy outside the checkout. See [the browser and MCP guide](browser-and-mcp.md)
for setup and reconnection.

## Code map

The [workspace](../workspace.blood) pins the compiler. The [lockfile](../package.lock)
pins the external ZIP library. Rebuild the CLI and WebAssembly together after
changing a shared library.

| Path under `blood/` | Responsibility |
| --- | --- |
| `cli/`, `project/` | Native file operations, project and ZIP codecs, attachment checks, project edits and bounded history. |
| `hands/` | [Procedural and fitted hands](hands.md), gesture and wrist math, landmarks, nail plates, portable identities, file codecs and Bloodshot exports. |
| `shot/` | [Bloodshot films and actors](bloodshot.md), GLB preflight, skin and shape playback, materials, shutter sampling, joint attachment transforms, recording I/O and camera framing. |
| `handalign/` | Reference-image traces, masks, projections, arm and body silhouette scores, fitting steps and posed mesh checks. |
| `handdetail/` | Skin, vein and cuticle color response, shader source and captured toe motion. |
| `digitpanel/` | Hand and foot cameras, gallery lighting, nail status, lash pigments and eye playback transitions. |
| `motion/`, `motioncapture/` | Shared gaze and eyelid motion, voice curves, facial CSV templates, parsing and interpolation. The host owns media attachments and playback clocks. |
| `skin/` | Skin files, tone and identity controls, pigment optics, surface uniforms, face and body maps, texture layouts and expression detail. |
| `dynamics/`, `footloads/` | Fitted hand contact, ankle and muscle response, sole sampling, arch loading, plantar chambers, toe springs, whole-body momentum, ground reaction, stiffness solves, support guides, surface traction, garment and probe pressure, and adaptive mesh refinement. |
| `seated/` | Seated motion, expression binding, support and arm corrections, pose caching and hair motion packet encoding. |
| `webcompanion/` | Browser permission decisions, service compatibility, route checks, approval timing and project request metadata. The browser holds credentials, file bodies and network handles. |
| `autofiles/` | Active-folder checks, project pagination, save and recovery plans, export prerequisites and receipts. The editor performs file and rendering operations. |
| `editor/`, `workspace/` | Presets, saved controls, gestures, navigation, undo and redo decisions, autosave, recovery, catalogs and development settings. |
| `commands/`, `wasm/` | JSON dispatch and typed-array exports. The [host loader](../src/blood.js) allocates temporary buffers per call. |
| `math/`, `body/`, `character/` | Mesh operations, body controls, fitted origins, morphs, age, expression calibration, skin weights and subdivision. |
| `state/`, `dna/`, `rig/` | Binary state and scan records, DNA validation and geometry, pose channels, influences and export preparation. |
| `survey/`, `skirt/`, `lips/` | Measurement sections and contours, skirt fitting, lip maps, fitting and registration. |
| `bodysolver/` | Native body assembly, rig and pose evaluation; the browser calls the region and landmark functions through typed arrays. |
| `normals/`, `posercontact/` | Normal calibration and pose contact. The live editor delegates centering, seeded displacement fields and plane distance to Blood. |
| `assets/`, `platform/`, `ik/`, `starter/` | Managed Python target metadata, hairstyle filenames, pose IDs and accessory defaults. The packages also expose other operations to native clients. |
| `mcp/`, `mcpio/` | MCP protocol, pairing, saved profiles, discovery and native event processing. |
| `locations/` | Cross-platform file locations used by the CLI, browser tooling and Companion. |

The native `autofiles.editor_authorize` operation checks grants and input
schemas for controls, variations, scans, file operations, wizard requests
and direct editor actions. It rejects commands with no native schema.
The interactive editor still uses the [host schemas](../src/automation/protocol.js)
and asks for control, file and capture permissions before running a tool.
Calling the native checker by itself performs no editor or file operations.

Several libraries have a native API and test coverage while their editor
integrations are in progress:

- `assembly/` reads body and face models with the shared `dna/` parser.
  `facemesh/`, `scan/` and `epicshape/` handle fitted surfaces, scan input
  and shape controls. `survey/` also provides body reports and corrections.
- `calf/` models calf deformation. The fitted toe and airborne pose passes in
  `footloads/` still have separate editor implementations.
- `groomdesign/`, `hair/` and `head/` handle hair and head surfaces.
  `presets/` and `catalog/` cover preset data and catalog operations.
- `companion/`, `services/` and `deploy/` contain host and release logic.

The browser and Node hosts still run the application, WebGL renderer,
network listeners, filesystem integrations and release scripts. The full
character workflow requires separately installed assets.

### Live contact and support

The editor binds each hand against the open mesh once. It keeps the joint
indices and selected palm triangles for the lifetime of that fit. Each
tip can displace a sample by up to 4 mm. The palm and rolling finger
passes subtract the displacement already recorded in the pressure field.
The host retains its position and pressure arrays between calls.

`dynamics.capture_body` reads 18 markers in the order returned by
`dynamics.body_model`. Bind once without radii, then reuse the resulting
trunk radius and 14 segment radii for each pose. Lengths use metres, mass
uses kilograms and time uses seconds. `dynamics.body_momentum` evaluates
link velocities between keys. After two consecutive intervals, apply the
new forces and moments to the middle pose. Start fresh on a seek, a gap
over 120 ms, or a change in mass, gravity or carried load.

`dynamics.normal_support` estimates the available normal impulse. Pass
its result to `dynamics.ground_support` with the two fitted soles and
contact weights in left, right order. The result reports applied loads,
the remaining force and moment, and work at the pelvis. During flight
both lists of ground contacts are empty. The ankle solver keeps its own
muscle history per side.

Run `blood --frozen test blood/dynamics blood/footloads --engine native`
for the native calculations. After `npm run build:wasm`, run
`node --test tests/platform/blood-{ankle,contact,support}.test.mjs` in
Bash or Zsh to check the live bindings with synthetic rigs.

### Soles, arches and toe support

Bind the sole once per rest shape with `footloads.bind_sole`. It assigns
weighted surface samples to twelve contact cells. `fitted_sole` reads a new
set of positions without reassigning the cells. An empty foot returns no
patches and its floor is positive infinity. The editor transports the
transverse axis using the ankle rotation, with a positional fallback when
the clip only has joint centres.

The arch lab uses `bind_arch` and `deform_arch` on a separate display mesh.
`footloads.arch_links` fits the five metatarsal heads; `arch_solve` and
`arch_energy` accept that fitted model including edits to pad positions
and restraints. The five loads are in newtons. A new solve starts at rest
so changing a slider and then undoing it gives the original equilibrium.

`bind_pads` fits eleven plantar chambers. On each contact step, Blood
clears pressure, solves the chambers and blends in the remaining classic
compression. An unloading foot retains strain while dropping its load.
The host writes the result back to the same surface only on success.

Recorded toe support has six floats per lesser toe at 24 Hz. The editor
keeps the original track views and caches each 240 Hz spring trajectory
separately. Blood selects the sample pair on both clocks, including when
seeking backwards through the start of the take. A zero authored joint
angle locks that toe. `tests/platform/blood-sole.test.mjs` covers the live
bindings with synthetic feet.

`bind_toe_gaps` groups triangles with at least 85% influence from the
same toe. `apply_toe_gaps` solves the four distances between free surfaces
and moves the joints with the skin. Web vertices receive a blend of the
neighboring shifts. The partition stays fixed while the bounds follow
the current fit.

`bind_relax` records the local hinges, skin weights and triangles for one
side. `fitted_relax` evaluates the current pose against the floor. Lift
inspection limits the five bends together if they would close a previously
open gap to 65 micrometres or less. Manual springs update the working mesh
in place. The local normal pass gathers all faces incident to the affected
vertices, preserving authored normals beyond the edited region.

`bind_air` records the sole samples and neutral foot pitch. `air_step`
uses their current heights, joint transforms and keyed channels to plan
both feet on each seek. A skipped frame keeps its identity. A processed
frame carries `airToes` even when both soles stay planted. **Keep** adds
the native hinge rotations to the existing local channels and stores the
virtual tip bends in the editable controls. Run
`node --test tests/platform/blood-toes.test.mjs` after rebuilding WASM.

### Kneeling and knee relief

`bind_seat` stores the fitted thigh, calf, foot and ball frames for both
legs. `seat_pitch` calibrates the shin and instep from the posed skin.
`seat_pose` writes root depth and eight local rotations. `seated_limit`
requests the 164° stop first, followed by up to fifteen bisections. The
editor evaluates its rig once per requested angle and reuses the limit
until weight, compliance, bracing or either material changes.

`bind_kneel` partitions the lower and upper skin in the rest shape.
`kneel_frame` projects the triangles onto a common 3 mm grid and returns
the calf and heel reactions in newtons, contact area in square metres,
depth and peak travel in metres. Request the six-value summary or append
nine values per grid row for inspection. `seat_contact` evaluates both
legs and commits the paired skin and relief mask together. The top of a
pointed foot can carry load here without creating plantar pressure.

`bind_heel` and `heel_bridge` follow the back of the ankle between its
moving endpoints. `bind_fold` and `fold_frame` smooth the hip and knee
creases over connected triangles. `bind_knee` and `knee_frame` use the
inspector's patellar arc, respect existing contact and settle the front
of a planted knee against the floor. The preview retains per-frame
corrections for the subsequent inverse kinematics pass.

`bind_plateau` indexes the fitted tibial plateau and the back of the
patella in separate 12 × 12 grids. `knee_clearance` resolves the femur
first, then computes patellar clearance against its corrected position.
These bounded translations move only the inspector's rigid atlas parts.

After rebuilding WASM, run `node --test tests/platform/blood-kneeling.test.mjs`
for paired contact, reverse seeks, load changes and rollback.

### Calf mechanics and replay

The calf inspector samples the fitted rig and owns the displayed buffers.
`humanoit.calf` computes support, muscle strain, cage geometry, material
response and contact. The inspector reports model estimates. A pose alone
cannot supply measured ground reaction forces or muscle activation.

- `bind_support` and `bind_load_area` select the soles and pressure faces.
  `fitted_calf_load` uses measured pressure when available, then falls back
  to support geometry. A solved load already includes weight and gravity.
- `cage_stations` supplies the heights for the rig's section sampler.
  `fitted_cage` builds the rings and tetrahedra. `grid_embed` returns
  four XYZ offsets and four interpolation weights per skin vertex.
  `fitted_basis` can produce the rest tangent, a full reduced model or
  just the mode buffers and free-node map for a replay worker.
- `bind_tissue` separates rest topology from changing material values.
  `fitted_tissue` solves the full volume. Contact retains material vertex
  keys, friction history and probe depth. The displayed surface is seated
  separately, so its final clearance does not change the reported pressure.
- `fitted_solid` advances the reduced model, including a separate unpressed
  reference under a probe. `fitted_motion` resets acceleration across seeks
  and gaps over 120 ms. `fitted_moving_skin` applies the recorded modes
  during replay and undo. The inspector keeps rigid anatomy outside the
  soft-tissue interpolation and rebinds when the mesh resolution changes.

The pressure study measures indentation against a reference at the same
mass and brace setting. On consecutive force-controlled frames, a residual
above 0.008 N can extend the solve up to twice the usual playback budget.
The inspector displays the achieved reaction and residual. The drive study
integrates 480 pedal steps at 120 Hz and samples 121 states at 30 Hz.

Run `node --test tests/platform/blood-calf.test.mjs` after rebuilding WASM.
After `npm run build:web`, `npm run test:calf:browser` compares the packaged
worker with the main thread and exercises pressure, scrubbing, the muscle
view and driven playback in Chromium with synthetic legs.

### Lower-leg surface and anatomical view

`bind_leg` fits shin sections and surface samples to the muscle core. The
cache watches the corresponding skin vertices and the four joint transforms
on that side. `shape_leg` edits bulk and padding while keeping a separate
rest profile for the tibia and fibula. `leg_envelope` removes the rotating
cover when the inspector needs the inner surface.

`bind_fibres` prepares 65 stations each for the medial head, lateral head
and soleus. `fitted_fibres` updates their material rows and projects the
result onto the skin. `calf_step` filters authored motion before
`loaded_calf` applies the measured ankle response. Playback and IK undo
use the recorded coefficients, even after the volume setting changes.
The host gathers just the fitted positions and sole samples. Blood computes
the radial and longitudinal displacements, lift in millimetres, shader
uniforms and reverse-order knee corrections.

`calf.inspector` lists the 19 schematic parts in selection order.
`bind_inspector` samples their paths and `inspector_mesh` emits capped,
side-specific triangles and UVs. `leg_cover` finds the first skin crossing
on 48 rays per station. `inspector_frame` uses those depths to seat the
soft surfaces around the rigid shafts and the common Achilles sheet. The
optional talus and calcaneus use the fitted neutral heel. The posterior pole
anchors both the tendon and the measured excursion of each head.

Run `node --test tests/platform/blood-lower-leg.test.mjs` for control
inheritance, binding invalidation, insertion, replay and malformed buffers.
The browser check also cancels and replaces cold fits, delivers late events
and verifies that only the active worker triggers a repaint.

### Pressure and garment contact

`createPressure` binds the fitted mesh and stores the returned Blood history
between frames. Give each garment a stable ID and each grip a stable key.
Pass `contactTime` in milliseconds. A backward seek clears recovery, as does
`reset()`. When the last grip lifts, keep sampling while `retained()` is true
so its spring can settle. Removing the item from `activeSources` drops its
grips immediately.

Blood computes the cuff, ring, probe and support footprints before moving
the surface. Its garment pass selects vertices for cloth contact, samples
the attached rim of a grip and projects elastic edges onto the connected
skin. The host runs the supplied cloth callbacks at those points. A tear
also samples the refined mesh in rest space, so fine relief can appear
between fitted vertices. The pressure preview projects the resulting load
by triangle area and preserves stronger pressure already on the skin.

The subdivision cache uses a copy of the narrow contact mask. Broad grip
and support loads join the normal update after this lookup. The weld table
maps UV vertices back to the deformed surface, including split seams. A
child is inside a field only when both parents are inside. The browser
keeps the existing position, normal and pressure arrays for rendering.
Once the callbacks have returned, `humanoit_pressure_frame` reconstructs
the patch, applies the loads, clips the sole and refreshes the normals in
one call. The adapter copies the frame and saves its new history only
after all of those steps succeed.

For the standalone native solver, create `humanoit.dynamics.PressureSolver`
with `create_pressure` and call `solve` per frame. The live editor uses
the same field kernels through the typed exports in `blood/wasm/`. Run
`node --test tests/platform/blood-pressure.test.mjs` after rebuilding the
WASM module to exercise the entire callback and history path on a small
synthetic surface.

### Fitting a rig for playback

The editor joins the head and body in `humanoit.rig`. A full skin preserves
each shared ancestor's contribution through its facial descendants. For
players limited to four weights, Blood evaluates sampled body and face motion,
including finger gestures and five idle samples. It fits each row in batches of
up to 4,096 vertices. The editor can cancel between batches.

Recorded expressions use a sparse factorization shared across the clip.
The solver adjusts only the unshared facial joints and limits a correction
to 8 mm per sample. The editable source binding stays unchanged. The
[public rig tests](../tests/platform/blood-rig.test.mjs) cover both playback
profiles and run with synthetic data.

## Verify a change

Blood tests live alongside the implementation in `*_tests.blood`. Use the
native engine for the whole workspace. For a focused run, for example:

```sh
blood --frozen test blood/character --engine native
node --test tests/platform/blood-character.test.mjs tests/platform/blood-rig.test.mjs
```

To exercise the gallery, eye preview and Companion adapters without a
character package, build the engine first. The reconnect suite uses
Playwright Chromium with a synthetic Companion and local WebAssembly.
Set `COMPANION_CHANNEL=chrome` to use an installed Chrome instead.

```sh
npm run build:blood
node --test tests/app/hand-thumbnail.test.mjs tests/app/foot-thumbnail.test.mjs tests/app/eye-playback.test.mjs
node --test tests/platform/blood-companion.test.mjs tests/platform/files-mcp.test.mjs tests/platform/blood-inputs.test.mjs
COMPANION_BROWSER=1 node --test tests/companion/reconnect.test.mjs
```

The [public tests](../tests/platform/) also exercise CLI and web archive
interoperability, boundary checks, recovery and editor transitions with
synthetic data. Run `npm test` for the broader suite after installing the
required local packs. Keep private models, project files, credentials and
generated engine binaries out of commits.

For changes that affect packaging, inspect the staged diff and run both
`npm run packages:audit -- --source-only` and `npm run packages:audit`
after rebuilding the affected artifacts. See the [contributor guide](../CONTRIBUTING.md)
and [third-party notices](../LICENSES.md).

Blood and its standard library are pre-release software. The Blood cryptographic
routines used for local content hashes are unaudited. Check package provenance,
redistribution rights and publisher terms independently.
