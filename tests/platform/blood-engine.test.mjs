// Platform checks for the native/WASM boundary. The solver, project format and
// domain tests run from their respective Blood packages using `blood test`.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {strToU8,unzipSync,zipSync} from 'fflate'
import {engine,request} from '../../src/blood.js'
import {normals,expand,patchNormals,topology,applySkin4} from '../../src/math/mesh.js'
import {packProject,unpackProject} from '../../src/platform/project-archive.js'
import {validateGlb,valid,validAsset,validate} from '../../src/platform/project-file.js'

const executable=fileURLToPath(new URL('../../output/humanoit'+(process.platform==='win32'?'.exe':''),import.meta.url))
const run=(...args)=>spawnSync(executable,args,{encoding:'utf8'})
function cli(...args){
  const p=run(...args)
  assert.equal(p.status,0,p.error?.message||p.stderr)
  return JSON.parse(p.stdout)
}

test('the engine imports no host APIs and exports only the reviewed interface',()=>{
  const bytes=readFileSync(new URL('../../output/blood/humanoit.wasm',import.meta.url))
  const wasm=new WebAssembly.Module(bytes)
  assert.deepEqual(WebAssembly.Module.imports(wasm),[])
  const manifest=readFileSync(new URL('../../blood/wasm/package.blood',import.meta.url),'utf8')
  const expected=[...manifest.matchAll(/"(humanoit_\w+)"/g)].map(m=>m[1])
  const runtime=['memory','__wasm_call_ctors','blood_alloc','blood_free','__blood_last_trap_ptr']
  assert.deepEqual(WebAssembly.Module.exports(wasm).map(entry=>entry.name).sort(),[...runtime,...expected].sort())
})

test('typed array subviews, reused outputs, large allocations and empty meshes',()=>{
  const points=Float64Array.of(88,0,0,0,1,0,0,0,1,0,77).subarray(1,10)
  const out=new Float32Array(12).fill(13)
  const faces=Uint16Array.of(0,1,2)
  assert.equal(patchNormals(points,faces,[0,3,6],out),out)
  assert.deepEqual([...out],[0,0,1,0,0,1,0,0,1,13,13,13])
  assert.deepEqual([...expand(points,[2,0])],[0,1,0,0,0,0])
  assert.deepEqual([...topology(3,faces).neighbors],[1,2,2,0,0,1])
  const skin=applySkin4({jointIds:[7,8,9,10,11],weights:[1,2,3,4,9],offsets:[0,5],baseIndex:[0]})
  assert.deepEqual([...skin.skinIndices],[7,8,9,10])
  assert.deepEqual(skin.skinWeights,Float32Array.of(.1,.2,.3,.4))
  const large=new Float32Array(3*160000)
  assert.deepEqual(normals(large,[]),large)
  assert.equal(normals([],[]).length,0)
  assert.throws(()=>normals(points,[0,1,3]),RangeError)
  assert.throws(()=>expand(points,[-1]),RangeError)
  assert.deepEqual([...normals(points,faces)],[0,0,1,0,0,1,0,0,1])
  assert.ok(engine.memory instanceof WebAssembly.Memory)
})

test('a project moves between a JS ZIP writer, Blood CLI and browser without losing attachments',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'humanoit-blood-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const original=join(dir,'before.humanoit'),updated=join(dir,'after.humanoit')
  const digest=async data=>Buffer.from(await crypto.subtle.digest('SHA-256',data)).toString('hex')
  const asset=Uint8Array.of(0,1,2,3,4,255)
  const id=await digest(asset)
  const doc={version:3,preset:'neutral',name:'Old',attachments:{front:{id}},unknown:{v:5}}
  const files={'project.json':strToU8(JSON.stringify(doc)),['assets/'+id]:asset,
    'thumbnail.jpg':Uint8Array.of(255,216,255,217)}
  const archive=zipSync(files)
  writeFileSync(original,archive)
  assert.equal(cli('inspect',original).attachments,1)
  const summary=cli('edit',original,updated,'--name','A "新"','--scale','1.25','--pin','0','168',
    '--age','43','--pose','stride','--rotate','head','30','0','-12','--amount','42','--undo','--redo')
  assert.equal(summary.scale,1.25)
  const wire=readFileSync(updated)
  assert.equal(await validate(wire,digest),true)
  const saved=unpackProject(wire,{store:true})
  assert.deepEqual(saved['assets/'+id],asset)
  assert.deepEqual(saved['thumbnail.jpg'],files['thumbnail.jpg'])
  const body=JSON.parse(new TextDecoder().decode(saved['project.json']))
  assert.deepEqual(body.unknown,doc.unknown)
  assert.equal(body.name,'A "新"')
  assert.deepEqual(body.angles.head,[30,0,-12])
  assert.equal(body.amount,42)
  assert.equal(body.detail.age,43)
  assert.equal(body.targets[0],168)
  assert.deepEqual(unzipSync(packProject(saved)),saved)
  assert.deepEqual(cli('document',updated),body)
  assert.notEqual(run('new',original).status,0)
  assert.deepEqual(new Uint8Array(readFileSync(original)),archive)
  const corrupt=zipSync({...files,['assets/'+id]:Uint8Array.of(9)})
  await assert.rejects(validate(corrupt,digest),/invalid/)
  assert.throws(()=>unpackProject(zipSync({...files,extra:asset}),{store:true}),/invalid/)
  assert.deepEqual(Object.keys(unpackProject(archive,{faceOnly:true})),['project.json'])
})

test('dispatch returns the same model in the CLI and WebAssembly',()=>{
  for(const name of ['editor.project','editor.controls','editor.presets']){
    for(const engine of ['epic','momentum']){
      const event={engine,preset:'evan'}
      assert.deepEqual(request(name,event),cli('invoke',name,JSON.stringify(event)))
    }
  }
  assert.throws(()=>request('editor.missing'),/Invalid engine request/)
  assert.notEqual(run('invoke','editor.controls','{}{}').status,0)
})

test('portable names and GLB lengths are checked on the byte range supplied',()=>{
  assert.equal(valid('猫.humanoit'),true)
  assert.equal(valid('NUL.friend.forma'),false)
  assert.equal(validAsset('folder/file.obj'),false)
  const data=new Uint8Array(32).subarray(4,28)
  const header=new DataView(data.buffer,data.byteOffset,data.length)
  ;[0x46546c67,2,24,4,0x4e4f534a,0x20207d7b].forEach((n,i)=>header.setUint32(i*4,n,true))
  validateGlb('view.glb',data)
  header.setUint32(12,5,true)
  assert.throws(()=>validateGlb('view.glb',data),{status:400})
})
