# Humanoit in Blood

Bloodboit is a partial port of Humanoit. The native `humanoit` executable can create,
inspect and edit local projects without Node, a GPU, or a character package.
The existing browser editor and Companion use the Blood engine compiled to
WebAssembly. They still use JavaScript for host integration and parts of the
application, including rendering and access to browser storage. The release
website and its published installers are separate from this checkout.

## Build

Use [Blood 0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25)
with its matching standard library and Clang 16 or newer. Building the
WebAssembly engine also requires LLVM’s `wasm-ld`.
The compiler and linker must be on `PATH`, or set `BLOOD_CC` and
`BLOOD_WASM_LD` to the corresponding executables. On macOS the linker is
distributed separately from Apple's Clang. The web toolchain needs Node
22.12 or newer. Run these commands at the repository root:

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

`build:blood` builds both the CLI and `output/blood/humanoit.wasm`. Rebuild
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

## Code map

The [workspace](../workspace.blood) pins the compiler. The [lockfile](../package.lock)
pins the external ZIP library. Rebuild the CLI and WebAssembly together after
changing a shared library.

| Path under `blood/` | Responsibility |
| --- | --- |
| `cli/`, `project/` | Native file operations, project and ZIP codecs, attachment checks, project edits and bounded history. |
| `hands/` | [Procedural and fitted hands](hands.md), gesture and wrist math, landmarks, nail plates, portable identities, file codecs and Bloodshot exports. |
| `handalign/` | Reference-image traces, masks, projections, arm and body silhouette scores, fitting steps and posed mesh checks. |
| `handdetail/` | Skin, vein and cuticle color response, shader source and captured toe motion. |
| `editor/`, `workspace/` | Presets, saved controls, gestures, navigation, undo and redo decisions, autosave, recovery, catalogs and development settings. |
| `commands/`, `wasm/` | JSON dispatch and typed-array exports. The [host loader](../src/blood.js) allocates temporary buffers per call. |
| `math/`, `body/`, `character/` | Mesh operations, body controls, fitted origins, morphs, age, expression calibration, skin weights and subdivision. |
| `state/`, `dna/`, `rig/` | Binary state and scan records, DNA validation and geometry, pose channels, influences and export preparation. |
| `survey/`, `skirt/`, `lips/` | Measurement sections and contours, skirt fitting, lip maps, fitting and registration. |
| `locations/` | Cross-platform file locations used by the CLI, browser tooling and Companion. |

Other workspace packages contain tested Blood implementations with integration
still in progress. `hair/`, `head/`, `skin/`, `dynamics/` and `motion/` cover
strand selection, head surfaces, appearance, contact and preview data.
`companion/`, `services/`, `deploy/` and `mcp/` contain host and protocol
logic. The existing JavaScript hosts still run the application, WebGL renderer,
network listeners, filesystem integrations and release scripts. A package
passing its unit tests does not establish end-to-end parity.

## Verify a change

Blood tests live alongside the implementation in `*_tests.blood`. Use the
native engine for the whole workspace. For a focused run, for example:

```sh
blood --frozen test blood/character --engine native
node --test tests/platform/blood-character.test.mjs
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
