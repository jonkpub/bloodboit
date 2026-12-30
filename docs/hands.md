# Hand Studio

[Build Bloodboit](blood.md#build) · [Native package](../blood/hands/) · [CLI](../blood/cli/hands.blood)

Create a left or right hand without downloading a character pack. The native
CLI and browser use the same Blood model, with 21 landmarks, 122 controls,
nine starting poses and separate skin and nail materials.

| Goal | File to use |
| --- | --- |
| Keep editing a hand | `name.hand.json` or a Bloodboit hand `.glb` |
| Generate or change the mesh in a Blood program | `native/blood/studio/name.blood` and `humanoit.hands` |
| Animate the fingers and reuse a rigged actor | **Bloodshot gesture** ZIP or `hand animate` |
| Light a 3D hand and animate the camera in Bloodshot | `bloodshot/src/examples/studies/name.blood` and `name.glb` |
| Composite a still on a Bloodshot timeline | `bloodshot/name.json` and `name.png` |
| Bundle the posed hand, film, recipe and timeline | The ZIP from **Export → Blood + Bloodshot** or `hand bundle` |

## In the browser

After [local setup](blood.md#build), choose **Hand Studio** on the project
launcher or visit `/hands.html`. The page works independently of Companion.
Choose a side and pose, then filter the adjustments by finger, label or
control ID. Enter an exact value beside a slider. The circular arrow removes
its override; entering zero sets an explicit value. Choosing a pose clears
pose overrides and keeps proportions, materials and nail settings.

Drag the hand to orbit or use the camera buttons. With the canvas focused,
arrow keys rotate, **+** and **−** zoom, and **Home** resets the camera.
**Joints** shows the landmarks and **Wire** shows the triangle edges.
Without WebGL 2 the editor renders a dorsal still in Blood. Preview camera
and overlay settings affect only the viewport.

Use **Save recipe** to download your edits. **Open** and drag-and-drop
accept recipes and GLBs that contain Bloodboit hand settings. Reopening a
GLB rebuilds the hand from those settings. Edits to its triangles in another
application do not transfer. **Export** also offers an editable `.blood`
file, a `.glb`, a transparent PNG or the complete ZIP.

### Shape a thumb and index circle

Choose **OK** for a circle with the other three fingers extended. Choose
**Pinch** for a precision grip with the other fingers curled. **Thumb**
shows the first web and both pads from an oblique palm view. The camera
angle mirrors when you choose it on the other hand. Use **Palm** to
inspect the base of the thumb and **Side** to check the nail edges.

To watch the hand close, start with **Open**, choose **OK** as the target
and drag the time slider to **1.20 s**. Turn on **Joints** to see the
thumb base pivot near the wrist. **Return to pose** restores the starting
hand. To edit the circle itself, select **OK** in the pose grid. Lower
**Precision pinch** to open the pads. Search for `thumbWebDepth`, `thenar`,
`indexRoll` or `thumbPad` to adjust the web, muscle, rotation or pad.

### Play a gesture

Choose a target beside **Play gesture**. Play or pause, or drag the time
slider to inspect any of the 144 frames. **Joints** follows the animated
skeleton. **Return to pose** or editing a control restores the editable
starting pose. Playback uses the same rigged GLB as the download and
requires WebGL 2.

Use **Export → Animated mesh** for the GLB alone, or **Bloodshot gesture**
for the editable Blood workspace, starting recipe and native film. Reopen
the animated GLB to restore both the starting design and its target. The
recipe alone stores only the starting design.

## From the command line

Run these examples from the Bloodboit root after building the native CLI.
Use a new output name for each write. The destination directory must exist.

```sh
output/humanoit hand new right.hand.json --preset pinch --side right \
  --set indexLength 6 --set thumbReach -1.2 --nail-edge 1.5
output/humanoit hand inspect right.hand.json
output/humanoit hand export right.hand.json right.glb
output/humanoit hand edit right.glb left.hand.json --side left \
  --reset indexLength --skin '#9d5d47' --nails off
output/humanoit hand bundle right.hand.json hand_study.zip
```

`hand controls` lists IDs and bounds. `hand --help` lists all file commands
and options. For labels, units and grouping use
`output/humanoit invoke hands.editor '{}'`. The hand controls are in `hands`
and `fingers`. Use `--set ID VALUE` more than once to combine changes.
`hand edit --preset` keeps existing overrides; remove unwanted ones with
`--reset ID`. The CLI refuses to overwrite a file, including a companion
GLB or PNG. For generated source, choose a lowercase identifier such as
`hand_study`. Avoid `tests` and names ending in `_tests` or `_spec`:
Blood reserves these for test modules.

The preset names are `neutral`, `relaxed`, `open`, `fan`, `pinch`, `ok`,
`point`, `hold` and `fist`. Make a copy of a recipe before changing it in a text
editor. This minimal example produces a left hand:

```json
{
  "format": "bloodboit.hand/1",
  "side": "left",
  "preset": "fan",
  "controls": { "fingerSpread": 68, "indexPip": 7 }
}
```

The [design](../blood/hands/design.blood) defines defaults and validation.
Angles use degrees, lengths and offsets use the units shown by each control.
`resolution` is the cell size in millimetres before scaling, from 1 to 3.
Smaller cells give more detail. `scale` ranges from 0.25 to 4. `skin` and
`polish` are sRGB `#RRGGBB` colors. `nails` toggles the plates, `nail_edge`
is in millimetres (−2 to 12), and `nail_taper` ranges from 0 to 0.8.
The [reader](../blood/hands/files.blood) accepts up to 64 KiB of recipe
JSON or a 32 MiB GLB and rejects duplicate and unknown recipe fields.

### Animate a hand

Choose a second preset as the target. The gesture keeps the hand's shape,
side, wrist, materials and scale. It starts from your current finger angles,
moves to the preset, holds briefly and returns over 2.4 seconds.

```sh
output/humanoit hand new ready.hand.json --preset open --resolution 1.4
output/humanoit hand animate ready.hand.json ok circle.zip
output/humanoit hand animate ready.hand.json pinch contact.glb
output/humanoit hand animate ready.hand.json pinch pinch_loop.zip
output/humanoit hand animate ready.hand.json fist fist_loop.blood
```

The `.blood` form writes a native Bloodshot film and its adjacent GLB.
The ZIP also includes a `native/` workspace. Its writer regenerates the
animated GLB. Run the same fetch, test and write commands as for a posed
hand. See [Bloodshot films and actors](bloodshot.md) for rendering and
timeline instructions.

## In a Blood project

Use Blood 0.0.26. If your compiler rejects the checkout pin, [select the
matching toolchain](blood.md#build) in a shell dedicated to the exported
project. The [hands package](../blood/hands/package.blood) has no
host capabilities or external dependencies. Unpack `hand_study.zip` in a
new directory. From its `native/` folder:

```sh
blood pkg fetch
blood --frozen test blood/studio --engine native
blood --frozen run write_hand.main -- rebuilt.glb
```

The first command downloads the public `humanoit.hands` library from the
revision in `package.lock`. Once it is cached, both frozen commands work
offline. Edit the settings in `blood/studio/hand_study.blood`, then rerun
the writer with a new filename. It never replaces an existing file. Copy
the result to `bloodshot/src/examples/studies/hand_study.glb` to use that
pose in the film. A timeline still is a separate export.

For the posed export, the `studio` package exposes three functions:
- `hand_study_design()` returns the typed settings.
- `hand_study_model()` returns `Option<humanoit.hands.Hand>` with skin,
  nails, bounds, landmark names and coordinates.
- `hand_study_glb()` returns `Option<Vec<u8>>` for writing a GLB directly.

For an existing workspace, add `"blood/hands"` to its members, copy the
package there, and add `Dep { name: "humanoit.hands", caps: [] }` to the
receiving package's dependencies. Generate the file using its real namespace:

```sh
output/humanoit hand blood right.hand.json hand_study.blood studio
```

Place `hand_study.blood` in the receiving package. In another file in that
package, change the settings before building:

```blood
namespace studio

pub fn larger_grip() -> Option<humanoit.hands.Hand> {
    let d = hand_study_design()
    d.controls.insert("grip", 44.0)
    humanoit.hands.model(d)
}
```

`humanoit.hands.joints(d)` evaluates landmarks without constructing a mesh.
`encode_design`, `decode_design`, `read_hand`, `glb` and `png` support
direct file integration. The [GLB writer](../blood/hands/glb.blood) emits
an indexed posed mesh with normals and PBR materials. Positions and
landmarks are in metres. In the default right hand +Y points toward the
fingertips, +Z toward the nails, +X toward the little finger. Root `extras`
holds `bloodboit`, `landmarkNames` and `landmarks`. In a posed export,
the landmarks are reference points and there are no animation tracks.

`humanoit.hands.animated_glb(d, "pinch")` creates a single skinned mesh
with an open bind pose, 21 joints, inverse binds, up to four weights per
vertex, position and rotation tracks, and three corrective shapes for
bent joints and pad contact. The clip has 49 keys at 20 Hz. The nail
plates follow the last phalanx of each finger. Vertex colors tint the
palm, folds, fingertips and nail beds.

The static mesh and the matching animation key share an open bind
surface. Opposing pads can separate again without a seam or a change in
vertex count. Blood calculates the thumb's reach, gathers the thenar
muscle and slides the first web along connected edges. At contact it
flattens the two pads against a common plane. The corrective positions
and normals are stored as standard glTF morph targets. No custom viewer
extension is needed.

The controls also allow exaggerated anatomy. Check the result from both
sides when combining several limits, changing individual joint angles
or extending the nails. The preset solver does not guarantee clearance
for every custom combination.

`humanoit.hands.read_saved_hand(bytes)` returns the design with an
optional gesture target, stored as `extras.motionTarget`. In the animated
ZIP, `studio.pinch_loop_motion()` builds the gesture and
`studio.pinch_loop_glb()` builds the static starting pose. Replace
`pinch_loop` with your film ID.

## In Bloodshot

Use a configured Bloodshot checkout and its own pinned compiler. Open a
fresh shell if you set `BLOOD_TOOLCHAIN` for Bloodboit. The posed film
uses Bloodshot's `Geometry3D.glb` loader and has no Bloodboit package
dependency. Copy the ZIP's `bloodshot/src/examples/studies/` pair into the
matching directory in Bloodshot. Alternatively, from the Bloodboit root
with Bloodshot in a sibling directory, generate the pair directly:

```sh
output/humanoit hand shot right.hand.json ../bloodshot/src/examples/studies/hand_study.blood
```

For an OK pose, both `hand shot` and `hand bundle` frame the circle
from the thumb side. The camera mirrors for a left hand. Use `--set orbit=0`
to hold this view, or `--set yaw=180` to look directly at the palm.

Use a lowercase asset name beginning with a letter and containing only
letters, digits and underscores. Keep the `.blood` and `.glb` names together.
Run these commands from the **Bloodshot root**:

```sh
./scripts/bloodshot verify hand_study --json
./target/hand_study --scout
./target/hand_study --still target/back.png --at f72 --size 960x768
./target/hand_study --still target/palm.png --at f72 --size 960x768 --set yaw=180
```

The silent static study orbits the posed hand for 144 frames at 60 fps. `yaw`
turns the subject in degrees. `orbit` sets camera travel; zero locks the
camera. The study normalizes display size while preserving the GLB's scale.

For a **timeline**, use the ZIP's `bloodshot/hand_study.json` beside
`hand_study.png`. This is a 1024 × 1024 transparent still placed on track 0
for 144 frames. You can also make this pair with `hand timeline`:

```sh
output/humanoit hand timeline right.hand.json ../bloodshot/target/plate.json
cd ../bloodshot
./scripts/bloodshot project validate target/plate.json --preflight
./scripts/bloodshot project still target/plate.json --at f72 -o target/frame.png
```

## Hands in the character editor

When a character package is installed, the editor uses its fitted body mesh.
Blood builds the palm and finger landmarks, seats the nail plates on the
posed fingers, deforms the surrounding skin and supplies the vein and skin
shader code. You can transfer a hand or foot identity to another character
without copying the body, materials library or global pose.

The fitted editor also offers **OK** in the hand pose controls. It uses
the same finger settings on the character’s own joints and skin weights.
Check pad contact on each fitted character, especially after changing
finger lengths.

The hand library frames each preview from the wrist and knuckles, then
fits the crop to the posed skin and the transformed edges of raised nails.
The [preview code](../blood/digitpanel/) mirrors the camera and lighting
for the opposite hand. After a pose change, run the nail overlap check
again: its result only applies to the pose that was checked.

Drawing alignment can use a visible thumb gap and individual fingertip
tracks to constrain a pose. It samples each requested image row once,
compares the projected arm with the marked outline and checks for crossed
fingers and folded triangles. If a sleeve hides the hand or the scan is
ambiguous, the fitter can decline the observation. Check the resulting hand
from another angle before saving it.

The browser supplies the image and camera callbacks, schedules fitting
passes and applies the results. See the [alignment library](../blood/handalign/),
[appearance library](../blood/handdetail/) and [editor adapters](../src/extremities/).
These character tools require local packages. The standalone workflows above
do not.

## Verification and limits

[Native tests](../blood/hands/) use synthetic meshes and procedural hands.
[Interoperability tests](../tests/platform/blood-hands.test.mjs) exercise
the CLI, browser engine, GLB topology, ZIP members, PNG data and history.
The [contact checks](../tests/platform/blood-hand-contact.test.mjs) compare
static and animated vertices and normals, replay the gesture backwards,
and check the nail plates against the thumb on each closing frame.
The browser check needs a built `output/web` and a Playwright Chromium
installation. Use a separate `HUMANOIT_HOME` when testing local Companion
staging. For the native animation and render checks, see the
[Bloodshot integration guide](bloodshot.md#run-the-integration-checks).

```sh
blood --frozen test blood/hands blood/handalign blood/handdetail blood/digitpanel --all-reaching --engine native
npm run build:blood
npm run test:hands
npm run build:web
npm run test:hands:browser
```

The standalone generator produces a procedural hand. Character editing
uses the fitted character's own mesh. Both paths share control names;
there is no automatic conversion between a `.humanoit` project and a
standalone recipe. Extreme settings can cause finger contact, merged
surfaces or nail intersections. Inspect contact and silhouette from
several angles before using a pose in a close-up.
