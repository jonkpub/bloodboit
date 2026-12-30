# Bloodshot films and actors

[Hand Studio](hands.md) · [Build Bloodboit](blood.md#build) · [Film exporter](../blood/shot/)

Use a hand, a posed model or an animated character in a native Bloodshot
scene. The export contains a Blood film and its adjacent GLB. Bloodshot reads
the local file, samples the rig and draws each exposure. Rendering requires
neither a browser nor a running Bloodboit process.

## Make a film

Build the [native CLI](blood.md#build) with Blood 0.0.26. Use a new name for
each export. From the Bloodboit root:

```sh
output/humanoit hand new open.hand.json --preset open --resolution 1.4
output/humanoit hand animate open.hand.json pinch pinch_loop.zip
```

For a thumb study, use `hand animate open.hand.json ok circle.zip` with
the same CLI. The `circle` film starts at an oblique palm angle that shows
the opening between the fingers. Use `--set orbit=0` to lock the view.
At frame 72 try `--set yaw=180` for the palm, or `--set yaw=-108` for a
right-hand profile (`108` for a left hand). These camera settings leave
the rig and the editable recipe unchanged.

You can also choose **Export → Bloodshot gesture** in Hand Studio. The ZIP
contains an editable `native/` Blood project, the starting recipe and these
files:

```text
bloodshot/
  README.txt
  src/examples/studies/
    pinch_loop.blood
    pinch_loop.glb
```

Extract the ZIP. Copy the two study files into `src/examples/studies/`
in a configured Bloodshot checkout. Create that directory if necessary.
Keep the files together, with their original names. The source refers to
the GLB by a path relative to the Bloodshot root.

For a character, choose **GLB delivery → Bloodshot film + GLB · ZIP** in
the editor's **Export** dialog, then use the posed, animation or game GLB
action. The usual rig and package requirements apply. An animation rig
needs an exported clip to move. Keep any `TERMS.txt`, embedded attribution
and original asset restrictions with the project. Exporting a film does
not grant permission to redistribute its contents.

With the same GLB delivery setting, **Local assembly** adds `character.blood`
beside `character.glb`. If the assembly includes `animation.glb`, it also
adds `animation.blood`. Copy each pair to `src/examples/studies/` and use
the commands in `bloodshot/character.txt` or `bloodshot/animation.txt`.
The films share the assembly's original GLBs. Choose a separate checkout
if it already contains a film with either of those names.

For an existing self-contained GLB you are authorized to use:

```sh
output/humanoit shot performance.glb actor_study.zip
output/humanoit shot performance.glb actor_study.blood
```

The second command writes a source file and an unchanged `actor_study.glb`.
When the input is already `actor_study.glb` beside the new source, the CLI
uses it in place. The CLI cannot recover separate license files from a GLB.
For lowercase film IDs use at most 48 ASCII letters, digits or underscores,
starting with a letter. Avoid reserved words, device names, `tests`, `_tests`
and `_spec` suffixes. Choose a name different from existing films.

### Export a recorded take

Select a saved take in **Project recordings**. **Export Bloodshot film**
writes a silent face performance. **Export Bloodshot film + WAV** includes
the voice take. The existing **Export GLB and audio** action still gives
you the original audio file. The film export decodes a copy locally. Blood
encodes the result as 48 kHz, 16-bit mono or stereo PCM. The original
recording stays in the project. Use only recordings you can share and review
the character and hairstyle terms before distributing any archive.

You can also attach a local recording to a GLB from the CLI:

```sh
output/humanoit shot performer.glb dialogue.zip --wav take.wav
```

The CLI accepts up to three minutes of 48 kHz mono or stereo PCM WAV,
16 or 24 bit. It preserves PCM samples and drops ancillary RIFF tags from
new copies. A `.blood` output writes both sidecars beside the film, reusing
an input that already has the matching path. Existing inputs stay unchanged.

Copy all three files (`dialogue.blood`, `dialogue.glb`, `dialogue.wav`)
to the same Bloodshot studies directory. The recording begins at frame
zero. An incomplete final frame is padded to the next 60 fps boundary.
When the clip ends first, the last pose holds. Muting keeps the duration.
Plain GLB exports default to silence even when a WAV exists nearby.

```sh
./scripts/bloodshot verify dialogue --json
./target/dialogue --audio-out target/mix.wav
./target/dialogue --set gain=-3 --lint --json
./target/dialogue --set voice=false --scout
```

The default gain is 0 dB. Inspect `audio_qa` and listen to the mix. A quiet,
clipped or abruptly cut recording can fail Bloodshot's audio checks. Adjust
gain for level or edit the source take for distortion or cuts. To render with
sound, omit `--no-audio`.

## Verify, inspect and render

Use **Bloodshot's own toolchain** in a separate shell. This integration was
checked with Bloodshot `d3585dc2473cb2bb86b89c405bec1aa82001fc01` and Blood
0.0.23. Follow that checkout's setup instructions. Run from its root:

```sh
./scripts/bloodshot verify pinch_loop --json
./target/pinch_loop --scout
./target/pinch_loop --params --json
./target/pinch_loop --stills target/poses --at f0,f36,f72 --size 720x900 --set orbit=0
./target/pinch_loop --render target/pinch_loop.mp4 --size 960x540 --no-audio
```

`verify` builds the film and checks the scene on the CPU. Inspect the
scout and the stills for framing, contact and texture coverage. Stills
and movies need a working Bloodshot render backend. At 60 fps, the hand
closes by frame 66, holds through frame 78 and releases. Frame 72 is at
1.2 seconds. The last exposure of the 144-frame film is frame 143.

| Parameter | Meaning |
| --- | --- |
| `--set clip=-1` | Select the first clip, or show the rest pose if there are no clips. |
| `--set clip=0` | Hold the authored rest pose. For a gesture this is the starting design. |
| `--set clip=2` | Play the second clip. Positive indices start at 1. |
| `--set voice=false` | Mute a recorded take. Use `true` to enable the adjacent WAV. |
| `--set gain=-3` | Lower the recording by 3 dB. The range is −60 to +24 dB. |
| `--set orbit=0` | Lock the camera. The default travel is 24 degrees. |
| `--set yaw=180` | Turn the subject around. The OK angle is −144° for a right hand and +144° for a left hand. |

The study frames the selected performance using sampled bounds. It retains
the original GLB scale in the file. A short, fast excursion between samples
can escape that frame; check the scout before a long render. To replace the
performance, export another compatible GLB and put it at the same asset path.

### Put motion on a timeline

Render the film first, then initialize a project from the movie. Use the
same size and frame rate for both commands, and keep the movie with the
timeline.

```sh
./scripts/bloodshot project init target/pinch_loop.mp4 --rate 60 --size 960x540 -o target/pinch_loop.json
./scripts/bloodshot project validate target/pinch_loop.json --preflight
./scripts/bloodshot project still target/pinch_loop.json --at f72 -o target/contact.png
./scripts/bloodshot project package target/pinch_loop.json -o target/handoff
./scripts/bloodshot project verify-package target/handoff
./scripts/bloodshot project validate target/handoff/project.json --preflight
```

This timeline uses rendered footage. To change the rig, lighting or camera,
edit the film and rerender. For a transparent still on a timeline, use
[`hand bundle` or `hand timeline`](hands.md#in-bloodshot).

## Place an actor in another film

Keep the generated source in the Bloodshot workspace. It exposes an `Actor`
in the film's namespace. For a film named `pinch_loop`, initialize the
actor once when building your scene:

```blood
let hand = bloodshot.pinch_loop.load_study(mut geometry, -1)?
let duration = hand.duration_s()
```

`load_study` reads the adjacent file with a bounded read. It needs
`std.sys.Fs` and reports `bloodshot.Error`. To supply your own bytes, use
`bloodshot.pinch_loop.load_actor(mut geometry, bytes, -1)?` instead.
Store the returned `bloodshot.pinch_loop.Actor` in your rig. Loading appends to the scene's geometry bank; an import error rolls back
that insertion. A held pose has zero duration. Load a separate actor for each
independent performance, even if two actors use the same bytes.

Inside `Painter.draw`, after starting the 3D scene, supply times in seconds
and the world transform at both ends of the shutter:

```blood
let t = bloodshot.secs(sample.t_ns)
let mount = bloodshot.Transform3D.at(bloodshot.v3(0.0, 0.0, 0.0))
let points = rig.hand.place(mut stage, t, t + stage.shutter_s, mount, mount)
```

`place` uses authored coordinates without the study's camera normalization.
It clamps times to track endpoints and returns world-space sample points
while scouting. You can reverse playback by subtracting each time from the
duration. Give moving actors distinct open and close transforms. The
[two-actor test film](../scripts/qa/bloodshot-cast.blood) demonstrates
independent clips, transforms, reverse sampling and a failed import.

### Attach a prop to a hand

`actor.has_anchor(name)` accepts a unique, nonempty GLB node name in the
selected scene. Use `place_tracked` in place of `place` when you need the
world transforms of a joint or rigid attachment:

```blood
let placed = rig.hand.place_tracked(mut stage, t, t + stage.shutter_s, mount, mount, ["index_tip"])
if placed.anchors.get_cloned("index_tip") is .Some(tip) {
    stage.scene3d.moving_instance(rig.marker, tip.open, tip.close, rig.paint)
}
```

Use the actual node names from your GLB. Missing and ambiguous names are
omitted. The returned transforms include the mount and animated ancestors
at both ends of the exposure. Compose any local offset onto each one. The
usual scout points are available as `placed.marks`.

### Run the two-actor example

[Reply](../examples/bloodshot/reply.blood) uses the same animated robot
twice. A light follows each robot's left wrist. The second robot answers
96 frames after the first. Build the example in Bloodboit after
`npm ci` and `npm run build:blood`:

```sh
node examples/bloodshot/make.mjs reply.zip
```

Copy the three study files from the ZIP into Bloodshot. From that root:

```sh
./scripts/bloodshot verify reply --json
./target/reply --scout --size 960x600
./target/reply --stills target/poses --at f54,f169 --size 960x600
./target/reply --render target/reply.mp4 --size 960x600 --no-audio
```

The example uses original procedural geometry. It needs no character
packages. `wave_study` also runs as a solo film.

## Supported inputs and limits

- Embedded GLB 2.0 triangle scenes, one binary buffer, up to 256,000,000
  bytes with up to 16 MiB of JSON. Use dense base vertex attributes, PNG
  or JPEG textures on the first UV set and uncompressed geometry. External URIs, required
  unsupported extensions and sparse base attributes are rejected.
- Rigid node hierarchies, skin palettes with multiple joint/weight sets,
  inverse bind matrices, dense and sparse position and normal morphs,
  and STEP, LINEAR and CUBICSPLINE channels. The generated film reads
  animation values and validates binary streams at load time. A successful
  export alone does not validate the entire binary payload.
- Bloodshot handles geometry, PBR materials and texture maps. For cutouts
  use non-interlaced 8-bit RGBA PNG. Vertex opacity is supported on untextured
  meshes. For textured meshes, bake opacity into the base-color PNG.
  Check transparency, lashes and hair
  against the editor. Browser shaders, live simulation, embedded player scripts and
  editor-only expression helpers do not run in the film.
- At most 4,096 visible primitives and 256 dynamic meshes. Each dynamic
  mesh can have up to 2,097,152 vertices and 4,194,304 triangles. Geometry,
  texture, morph and animation budgets also apply across the scene.
  Reduce density or export a smaller selection if an import exceeds a limit.
- The automated checks use procedural hands and synthetic models. Character
  packages are installed separately. Their exact appearance and motion need
  review with the assets you intend to use.

## Run the integration checks

Build Bloodboit and configure Bloodshot separately. From Bloodboit's root,
point `BLOODSHOT_ROOT` at the configured checkout:

```sh
npm run build:blood
npm run test:hands
npm run test:bloodshot:browser
BLOODSHOT_ROOT=../bloodshot npm run test:bloodshot
BLOODSHOT_ROOT=../bloodshot npm run test:bloodshot -- --render
```

The browser check needs Playwright Chromium. It exercises saved takes,
permission prompts, Web Audio decoding and downloads against synthetic
input. The native checks also cover the editor's game and animation
exporters, multi-weight face motion, sparse expressions, recording gain
and sample alignment.

The [test harness](../scripts/qa/bloodshot.mjs) copies the configured
sources and dependencies into a temporary checkout. It compiles exported
films, compares sampled vertices and normals against independent references,
tries malformed streams and checks framing. `--render` adds stills, a short
movie and timeline preflight. The harness removes its temporary checkout
on exit. Existing studies and render targets in Bloodshot stay untouched.
