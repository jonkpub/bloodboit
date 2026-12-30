// Build the example from original procedural geometry. The application never
// ships a baked character, and a clean checkout needs no character packages.
import {readFile,writeFile} from 'node:fs/promises'
import {strToU8,zipSync} from 'fflate'
import {shotFiles} from '../../src/bloodshot.js'
import {figureGlb} from '../../tests/fixtures/bloodshot-rig.mjs'

const path=process.argv[2]
if(!path?.endsWith('.zip')||process.argv.length!==3)
  throw Error('Usage: node examples/bloodshot/make.mjs reply.zip')

const files=shotFiles(await figureGlb(),'wave_study')
files['bloodshot/src/examples/studies/reply.blood']=await readFile(new URL('reply.blood',import.meta.url))
files['README.txt']=strToU8(`Reply · two actors and a wrist light

Copy all three files in bloodshot/src/examples/studies/ into the matching
directory of a configured Bloodshot checkout. Use its pinned Blood compiler.
From the Bloodshot root:

  ./scripts/bloodshot verify reply
  ./target/reply --scout --size 960x600
  ./target/reply --stills target/poses --at f54,f169 --size 960x600
  ./target/reply --render target/reply.mp4 --size 960x600 --no-audio

The left figure waves first. The smaller figure answers after 96 frames.
Edit reply.blood to change their placement, timing and wrist lights.
See bloodshot/README.txt to run the solo film.
`)
const archive=zipSync(files,{level:6,mtime:new Date(1980,0,1)})
await writeFile(path,archive,{flag:'wx'})
console.log('Created '+path)
