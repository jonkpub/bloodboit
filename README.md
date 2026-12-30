<h1 align="center">Bloodboit</h1>

<p align="center">A Blood port of Humanoit, the open-source 3D character editor.</p>

<p align="center">
  <a href="docs/blood.md">Blood engine and CLI</a> ·
  <a href="docs/hands.md">Hand Studio</a> ·
  <a href="docs/bloodshot.md">Bloodshot</a> ·
  <a href="#run-locally">Run the editor</a> ·
  <a href="docs/editor.md">Editor guide</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

[![Code license MIT](https://img.shields.io/badge/code-MIT-388160?style=flat-square)](LICENSE)
[![Blood 0.0.26](https://img.shields.io/badge/Blood-0.0.26-9b2743?style=flat-square)](docs/blood.md#build)
[![Node.js 22.12 or newer](https://img.shields.io/badge/Node.js-22.12%2B-567846?style=flat-square)](#run-locally)
[![Desktop Chrome and Edge](https://img.shields.io/badge/desktop-Chrome_%C2%B7_Edge-496eaa?style=flat-square)](#run-locally)

**Status: partial port.** This fork starts from [Humanoit 1.4.0](https://github.com/azakhary/humanoit).
The editor runs Blood code through WebAssembly. A native executable uses the same libraries to work with `.humanoit` projects offline.

| What you can use | Where it runs |
| --- | --- |
| Pose, sculpt and animate a standalone hand | [Hand Studio and native CLI](docs/hands.md) |
| Render a gesture or a character GLB, or reuse the actor in a native film | [Bloodshot films and actors](docs/bloodshot.md) |
| Create, inspect and edit projects, change a pose, undo edits and validate GLB files | [Native CLI](docs/blood.md#work-with-local-files) |
| Load and save project archives, recover drafts, manage history and preview edits | [Browser editor](src/app/) with the [Blood engine](blood/) |
| Apply character controls, morph shapes, calculate skin weights, read DNA and rig data, and run measurement, skirt and lip tools | [WebAssembly bindings](blood/wasm/) |
| Frame hand and foot presets, preview eye motion and check raised fingernails | [Editor previews](blood/digitpanel/) with Three.js rendering |
| Import facial curves, sample voice clips and play seated motion | [Motion tools](blood/motioncapture/) and [seated playback](blood/seated/) |
| Check Companion compatibility and save versioned projects through editor automation | [Companion decisions](blood/webcompanion/) and [file operations](blood/autofiles/) |
| Pair an assistant with the editor, list tools and restore saved profiles | [Native Blood MCP server](docs/blood.md#native-mcp-server) with a Node host and portable SDK fallback |
| Render with Three.js, interact with browser storage and connect to Companion | JavaScript hosts with shared Blood libraries |

The [porting guide](docs/blood.md#code-map) distinguishes live integrations from libraries still being connected. Full feature parity remains unverified. Character packages are installed separately.

## Try the native CLI

With [Blood 0.0.26 and Clang](docs/blood.md#build), run these commands from a fresh checkout. The example needs no browser, Node.js or character download.

```sh
blood pkg fetch
blood --frozen build humanoit.cli.main -o output/humanoit
output/humanoit new before.humanoit neutral 'First study'
output/humanoit edit before.humanoit after.humanoit --age 45 --rotate head 0 10 0
output/humanoit inspect after.humanoit
```

The CLI creates a new file for each write and refuses to overwrite existing projects. See the [command examples](docs/blood.md#work-with-local-files) for measurements, JSON and joint edits.

## Make a hand

The standalone hand generator runs in Blood with no character download.
After building the CLI, create an editable pinch pose and a project ZIP:

```sh
output/humanoit hand new pinch.hand.json --preset pinch --set indexLength 6
output/humanoit hand bundle pinch.hand.json pinch_study.zip
```

The ZIP contains a runnable Blood workspace, a Bloodshot film with a posed GLB,
and a Bloodshot timeline with a transparent still. From the extracted `native/`
folder, run `blood pkg fetch` once, then `blood --frozen run write_hand.main -- rebuilt.glb`.
Open **Hand Studio** from the project launcher or visit `/hands.html`.
Choose **Open**, set the target to **OK**, then select **Thumb** to see the
pads meet at 1.20 seconds. Choose **Export → Bloodshot gesture** for the
editable animation.

You can also animate the pose or make a film from an existing GLB in the CLI:

```sh
output/humanoit hand new open.hand.json --preset open
output/humanoit hand animate open.hand.json ok circle.zip
output/humanoit hand animate pinch.hand.json open release_loop.zip
output/humanoit hand animate pinch.hand.json open release.glb
output/humanoit shot release.glb release_study.zip
```

See [Hand Studio](docs/hands.md) for editable projects and
[Bloodshot films and actors](docs/bloodshot.md) for rendering, clip selection
recorded takes and wrist attachments. The [Reply example](examples/bloodshot/reply.blood)
uses two animated actors and runs without a character package.

With a character package installed, the [character editor](docs/hands.md#hands-in-the-character-editor)
also uses Blood for fitted landmarks, raised nails, hand and foot identities,
and drawing-based alignment.

## The editor

[![A character’s eyes follow the cursor in Humanoit’s eye motion editor](docs/images/eye-motion.webp)][demo]

[Watch the original Humanoit demo (1:16)][demo] · [Upstream hosted editor](https://humanoit.dev/) · [Support the original creator](https://humanoit.dev/donate)

The demo, hosted editor and translated guides describe upstream Humanoit. To try the Blood port, [build this checkout](#run-locally).

[Deutsch](docs/de.md) · [简体中文](docs/zh-CN.md) · [Türkçe](docs/tr.md) · [Bahasa Indonesia](docs/id.md) · [First character](#your-first-character) · [Export](#save-and-export)

[demo]: https://video.twimg.com/amplify_video/2133211746189922305/vid/avc1/1920x1080/_6E1hlqokYXMovEn.mp4

Think of the body and face controls in **MetaHuman Creator**, the strand grooming tools in **Ornatrix** and the pattern-based clothing design in **Marvelous Designer**. Humanoit brings these workflows together in one open-source 3D editor.

Sculpt a smile. Comb and trim individual locks of hair. Draw a 2D pattern, sew the panels together and simulate how the fabric drapes. Then change the character’s proportions and check the fit again without moving files between apps.

**One character. One project. One editor.**

<p align="center">
<a href="docs/images/iris.webp"><img src="docs/images/iris.webp" width="32%" alt="A blue-grey iris, individual lashes and reflections along the lower eyelid"></a>
<a href="docs/images/ribbon.webp"><img src="docs/images/ribbon.webp" width="21.6%" alt="A dark ribbon tied in a bow just above the knee"></a>
<a href="docs/images/stance.webp"><img src="docs/images/stance.webp" width="24%" alt="A relaxed stance with one foot turned slightly outward and soft shadows on the floor"></a>
<a href="docs/images/tiptoe.webp"><img src="docs/images/tiptoe.webp" width="17.2%" alt="Side view of a raised heel with the toes flexed against the floor"></a>
</p>

The local browser preview opens Petite in desktop Chrome or Edge without Companion. You choose where to save your projects. Native tools such as [cloth simulation](docs/companion.md#optional-models-and-solvers) still use Companion.

## Run locally

Use **Node.js 22.12 or newer**, [Blood 0.0.26, Clang and `wasm-ld`](docs/blood.md#build).
If your compiler requires a newer checkout pin, [select Blood 0.0.26 for this workspace](docs/blood.md#build).
To build the CLI, MCP server and browser editor, then run the public tests without downloading a character:

```sh
npm ci
blood pkg fetch
npm run build:blood
npm run test:public
npm run build
```

For the full character preview, continue with:

```sh
npm run setup:local
npm run dev
```

`npm run setup:local` asks where to save the character files, shows the publisher terms, downloads and checks the files after you agree, and sets `HUMANOIT_PREVIEW_HOME` in the ignored `.env.local` file. See [local setup](docs/local-setup.md).

Open [localhost:5848](http://localhost:5848/) and choose **New Project**. The browser downloads about 83 MB of character data on first use. Choose a Projects folder from **Open** or **Save As**.

[First launch and troubleshooting](docs/editor.md#first-launch) · [System requirements](docs/packages.md#what-a-new-computer-still-needs) · [What runs locally](docs/companion.md#what-runs-where)

## Your first character

Start a new **Petite** project. In **Body → Params**, pin **Height** and adjust another measurement. Press <kbd>F</kbd> to frame the body, then hold <kbd>Alt</kbd> and drag to orbit. Each image below opens at full size.

For a stylized character, choose **Explore Templates → Anime**. The [illustrated character guide](docs/editor.md#start-with-anime) covers applying the body and face separately, fitting a drawing set and changing the renderer.

<table>
<tr>
<td width="50%" valign="top">
<a href="docs/images/face.webp"><img src="docs/images/face.webp" alt="Face sculpting landmarks with the nose tip selected" width="100%"></a>
<br><b>01 · Sculpt the face</b>
<p>In <b>Face → Sculpt</b>, turn on <b>Markers</b>. Drag the nose tip, then hold <kbd>Shift</kbd> and drag to change its depth. Try <b>Expression → Smile</b> to check the result.</p>
</td>
<td width="50%" valign="top">
<a href="docs/images/hair.webp"><img src="docs/images/hair.webp" alt="Using the Tint brush to paint violet streaks into a blue bob" width="100%"></a>
<br><b>02 · Groom the hair</b>
<p>Choose <b>Shadow Blonde · Layered Waves</b> in <b>Hair → Hairstyle</b>. Open <b>Edit hairstyle → Edit</b>, select <b>Strands → Tint</b> and choose an accent color. Click a lock to add a streak.</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="docs/images/pattern.webp"><img src="docs/images/pattern.webp" alt="Front and back pattern panels beside the fitted 3D skirt and its pleat controls" width="100%"></a>
<br><b>03 · Edit a garment pattern</b>
<p>In <b>Clothing → Library</b>, add the <b>Foldover sweater</b> and <b>Knife-pleated skirt</b>. In <b>Outfit</b>, select the skirt and open <b>Pattern</b> to edit the panels. Select the sweater to <a href="docs/images/clothing.webp">change its color</a> under <b>Material → Dye</b>.</p>
</td>
<td width="50%" valign="top">
<a href="docs/images/hand.webp"><img src="docs/images/hand.webp" alt="Hand wireframe with a measurement following the middle finger from the wrist to the fingertip" width="100%"></a>
<br><b>04 · Check the proportions</b>
<p>Choose <b>Hands → Pose → Fan</b>. In <b>Measure</b>, select <b>Wrist to tip · chain</b> and turn on <b>Show guide</b>. Switch to <b>Wireframe</b> to see where the measurement runs.</p>
</td>
</tr>
</table>

To see your character move, open **Animation → Library** and play **Idle**. Pause and choose **Keep this frame** to keep editing the pose, or press <kbd>Esc</kbd> to restore the original pose.

## Save and export

Save the editable project first. Then choose **Export** in the top bar.

| Choose | Result |
| --- | --- |
| Editable project | A `.humanoit` file you can reopen with the wardrobe and character settings intact |
| Rigged model | A GLB in the current pose with the visible wardrobe |
| Animation rig | A neutral GLB with clips selected in **Pose → Rigging** |
| Surface model | An OBJ of the posed geometry |
| Measurements | A CSV of targets, fitted values and slider bounds |
| Viewport image | A PNG from the current camera |
| Character sheet | A PNG with the front, three-quarter, left and back views at one scale |

See the [editor guide](docs/editor.md) for shortcuts, cloth previews, texture maps and rig setup. Check the [terms for the assets you use](LICENSES.md) before sharing a project or export.

## Development

- **Check the port.** Run `blood --frozen test --all-reaching --engine native` and `npm run test:public` after building. Run `npm test` for the full suite with local packages.
- **Explore the code** in the [editor](src/app/), [hair tools](src/hair-studio/), [clothing tools](src/clothing/), [Companion](companion/) and [package catalog](services/package-catalog.mjs).
- **Find or move local files.** Everything Companion installs or downloads stays in `~/Humanoit`, or in `HUMANOIT_HOME` if set. Projects and provider keys keep their own locations. See [where Companion keeps files](docs/companion.md#where-companion-keeps-files).
- **Host the editor or connect an assistant** using the [browser and MCP guide](docs/browser-and-mcp.md). The [Companion guide](docs/companion.md) covers native tools and hardware support.
- **Contribute to this fork** using the [contribution guide](CONTRIBUTING.md). Please [report security issues privately](SECURITY.md).

## License and credits

Based on Humanoit by [Avetis Zakharyan and contributors](AUTHORS). Humanoit’s original code, documentation and three Soft Porcelain v1 texture maps use the [MIT License](LICENSE). Keep the copyright and permission notices in copies or substantial portions of the software or maps. A visible credit such as “Based on Humanoit by Avetis Zakharyan” is welcome and optional.

[Third-party components and assets](LICENSES.md) have their own terms. The editor lists them under **About Humanoit → Licenses and credits**.
