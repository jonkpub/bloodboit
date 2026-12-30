// Native and WASM entry points must produce interchangeable Bloodshot
// films. npm run test:bloodshot additionally compiles and samples them.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {unzipSync,strFromU8,strToU8} from 'fflate'
import {animatedHand,handFile,readHand,readHandProject} from '../../src/hands/files.js'
import {assemblyStudies,shotBundle,shotName} from '../../src/bloodshot.js'
import {chunks,writeGlb} from '../../src/rig/sparse.js'
import {posedExport,performanceGlb,testRecording} from '../fixtures/bloodshot.mjs'
import {editorRig} from '../fixtures/bloodshot-editor.mjs'
import {figureGlb} from '../fixtures/bloodshot-rig.mjs'
import {gestures,checkHand} from '../fixtures/shot-reference.mjs'

const binary=fileURLToPath(new URL('../../output/humanoit'+(process.platform==='win32'?'.exe':''),import.meta.url))
function cli(ok,...args){
  const r=spawnSync(binary,args,{encoding:'utf8'})
  assert.ifError(r.error)
  if(ok)assert.equal(r.status,0,r.stderr)
  else assert.ok(r.status>0&&r.signal===null,'unexpected success or crash: '+args.join(' '))
  return r.stdout
}
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'bloodboit-film-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return name=>join(dir,name)
}
function unpack(bytes,name){
  const files=unzipSync(bytes)
  const path='bloodshot/src/examples/studies/'+name
  const glb=files[path+'.glb'],source=strFromU8(files[path+'.blood'])
  assert.ok(source.includes('namespace bloodshot.'+name+'\n'))
  assert.ok(source.includes(`"src/examples/studies/${name}.glb"`))
  assert.ok(source.includes('JOINTS_$suffix'))
  assert.ok(!source.includes('__MODEL__'))
  assert.ok(strFromU8(files['bloodshot/README.txt']).includes('verify '+name))
  return {files,glb,source}
}

for(const {design,target} of gestures)test(`native and WASM ${design.side} gesture → ${target} plays in Three.js`,async t=>{
  const path=temp(t)
  writeFileSync(path('pose.hand.json'),JSON.stringify(design))
  const name='study_'+target
  const raw=animatedHand(design,target)
  await checkHand(raw,design,target)
  const fromStudio=handFile(design,'motion',name,'studio',target)
  const {files,glb,source}=unpack(fromStudio,name)
  assert.deepEqual(glb,raw)
  assert.deepEqual(readHandProject(glb),{design,target})
  const {json}=chunks(glb)
  assert.equal(json.extras.motionTarget,target)
  assert.deepEqual(json.extras.bloodboit,design)
  const {channels,samplers}=json.animations[0]
  assert.equal(channels.length,41)
  assert.equal(channels.filter(c=>c.target.path==='rotation').length,20)
  const driver=channels.find(c=>c.target.path==='weights')
  assert.equal(driver.target.node,21)
  assert.equal(json.accessors[samplers[driver.sampler].output].count,49*3)
  assert.deepEqual(json.meshes[0].weights,[1,0,0])
  for(const p of json.meshes[0].primitives)assert.equal(p.targets.length,3)
  assert.ok(Number.isInteger(json.meshes[0].primitives[0].attributes.COLOR_0))
  assert.deepEqual(readHand(files[name+'.hand.json']),design)
  const blood=strFromU8(files['native/blood/studio/'+name+'.blood'])
  assert.ok(blood.includes(`humanoit.hands.animated_glb(${name}_design(), "${target}")`))
  assert.ok(strFromU8(files['native/blood/write_hand/main.blood']).includes(`studio.${name}_motion()`))
  assert.ok(strFromU8(files['native/blood/studio/model_tests.blood']).includes(`${name}_motion()`))
  assert.ok(strFromU8(files['native/package.lock']).includes('blake3:'))
  const generate=(ok,suffix)=>cli(ok,'hand','animate',path('pose.hand.json'),target,path(name+suffix))
  generate(true,'.blood')
  assert.equal(readFileSync(path(name+'.blood'),'utf8'),source)
  assert.deepEqual(new Uint8Array(readFileSync(path(name+'.glb'))),raw)
  assert.equal(JSON.parse(cli(true,'hand','inspect',path(name+'.glb'))).motion_target,target)
  generate(true,'.zip')
  assert.deepEqual(unzipSync(readFileSync(path(name+'.zip'))),files)
  for(const ext of ['.glb','.blood','.zip'])generate(false,ext)
  cli(true,'hand','animate',path(name+'.glb'),target,path('direct.glb'))
  assert.deepEqual(readFileSync(path('direct.glb')),readFileSync(path(name+'.glb')))
  cli(false,'hand','animate',path(name+'.glb'),'missing',path('absent.glb'))
  assert.ok(!existsSync(path('absent.glb')))
  assert.throws(()=>animatedHand(design,'unknown'))
})

test('posed editor download keeps all meshes, placed markers and original attribution',async()=>{
  const plain=await posedExport(false)
  const exported=await posedExport()
  assert.equal(exported.name,'model_01_posed_study.zip')
  assert.equal(exported.type,'application/zip')
  assert.deepEqual(exported.terms,plain.terms)
  const {files,glb}=unpack(exported.bytes,'model_01_posed_study')
  assert.equal(files['bloodshot/TERMS.txt'],undefined)
  assert.deepEqual(glb,plain.bytes)
  const {json}=chunks(glb)
  assert.equal(json.meshes.length,3)
  assert.equal(json.skins[0].joints.length,2)
  assert.deepEqual(json.nodes[0].scale,[1.5,1.5,1.5])
  assert.equal(shotName('🚲'),'model_study')
  assert.equal(shotName('../TeSts'),'model_tests_study')
  assert.ok(shotName('a'.repeat(512)).length<=48)
})

test('full and game rig film exports preserve every joint, shape, key and vertex stream',async t=>{
  const path=temp(t)
  for(const profile of [undefined,'mixamo','mixamoColon','godot','ue5']){
    const id=profile?.toLowerCase()??'full'
    const raw=await figureGlb(profile)
    const {json}=chunks(raw)
    assert.equal(json.skins[0].joints.length,profile?52:1185)
    assert.equal(json.meshes[0].primitives[0].targets.length,51)
    assert.equal(json.accessors.filter(a=>a.sparse).length,51)
    assert.equal(json.animations[0].channels.length,7)
    assert.ok(json.animations[0].channels.some(c=>c.target.path==='weights'))
    const web=unpack(shotBundle(raw,id),id)
    assert.deepEqual(web.glb,raw)
    writeFileSync(path('take.glb'),raw)
    cli(true,'shot',path('take.glb'),path(id+'.zip'))
    const native=unpack(readFileSync(path(id+'.zip')),id)
    assert.deepEqual(native.glb,raw)
    assert.equal(native.source,web.source)
  }
})

test('multi-clip, sparse and textured scene passes intact with embedded and separate notices',async t=>{
  const path=temp(t)
  const {json,bin}=chunks(await performanceGlb())
  assert.equal(json.animations.length,3)
  assert.ok(json.accessors.some(a=>a.sparse))
  assert.ok(json.meshes.some(m=>m.primitives[0].attributes.JOINTS_1!=null))
  assert.ok(json.materials.some(m=>m.alphaMode==='MASK'))
  json.asset.copyright='Synthetic test fixture'
  json.extras={label:'This text must stay in the GLB.'}
  const raw=writeGlb(json,bin)
  const name='actor'
  const terms=strToU8('Synthetic fixture terms.')
  const {files,glb,source}=unpack(shotBundle(raw,name,terms),name)
  assert.deepEqual(glb,raw)
  assert.deepEqual(files['bloodshot/TERMS.txt'],terms)
  assert.ok(!source.includes(json.extras.label))
  // Include a nonzero typed-array offset to check the header view.
  const wrapped=new Uint8Array(raw.length+14)
  wrapped.set(raw,7)
  assert.deepEqual(shotBundle(wrapped.subarray(7,-7),name),shotBundle(raw,name))
  writeFileSync(path('actor.glb'),raw)
  cli(true,'shot',path('actor.glb'),path('actor.blood'))
  assert.equal(readFileSync(path('actor.blood'),'utf8'),source)
  cli(true,'shot',path('actor.glb'),path('actor.zip'))
  const packed=unpack(readFileSync(path('actor.zip')),name)
  assert.deepEqual(new Uint8Array(packed.glb),raw)
  assert.equal(packed.source,source)
  cli(false,'shot',path('actor.glb'),path('actor.blood'))
  assert.deepEqual(new Uint8Array(readFileSync(path('actor.glb'))),raw)
  for(const existing of ['blood','glb']){
    const id='keep_'+existing
    writeFileSync(path(id+'.'+existing),'preserve')
    cli(false,'shot',path('actor.glb'),path(id+'.blood'))
    assert.equal(readFileSync(path(id+'.'+existing),'utf8'),'preserve')
    assert.ok(!existsSync(path(id+(existing==='glb'?'.blood':'.glb'))))
  }
})

test('editor animation, performance and game exports keep their original skin, clips and shape data',async()=>{
  for(const mode of ['take','reel','game']){
    const raw=await editorRig(mode)
    const {json}=chunks(raw)
    const p=json.meshes[0].primitives[0]
    assert.equal(json.skins[0].joints.length,mode==='game'?52:1185)
    assert.equal(p.targets?.length??0,mode==='take'?0:51)
    assert.equal('WEIGHTS_1' in p.attributes,mode!=='game')
    assert.equal(json.animations?.[0]?.channels.length??0,mode==='take'?5:mode==='reel'?1:0)
    if(mode!=='take')assert.ok(p.targets.every(target=>json.accessors[target.POSITION].sparse))
    assert.deepEqual(Buffer.from(unpack(shotBundle(raw,'model_'+mode),'model_'+mode).glb),Buffer.from(raw))
  }
})

test('assembly films share root GLBs without changing the original files or terms',async()=>{
  const files={'character.glb':await performanceGlb(),'TERMS.txt':strToU8('Retain me')}
  const still=assemblyStudies(files)
  assert.deepEqual(Object.keys(still),['character.blood','bloodshot/character.txt'])
  assert.match(strFromU8(still['character.blood']),/namespace bloodshot\.character\b/)
  files['animation.glb']=await editorRig('take')
  const before=Object.keys(files)
  const both=assemblyStudies(files)
  assert.deepEqual(Object.keys(files),before)
  assert.deepEqual(Object.keys(both),[...Object.keys(still),'animation.blood','bloodshot/animation.txt'])
  for(const name of ['character','animation']){
    assert.match(strFromU8(both[name+'.blood']),new RegExp(`src/examples/studies/${name}\\.glb`))
    assert.match(strFromU8(both[`bloodshot/${name}.txt`]),new RegExp(`verify ${name}`))
  }
  assert.throws(()=>assemblyStudies({...files,'animation.glb':Uint8Array.of(0)}))
  assert.equal(strFromU8(files['TERMS.txt']),'Retain me')
})

test('recorded takes preserve a stereo WAV beside the rig and enable sound only by request',async()=>{
  const raw=await performanceGlb()
  const audio=testRecording()
  const files=unzipSync(shotBundle(raw,'talk',strToU8('Keep with the take'),audio))
  const path='bloodshot/src/examples/studies/talk'
  const data=Buffer.from(files[path+'.wav'])
  assert.equal(data.toString('ascii',0,4),'RIFF')
  assert.equal(data.toString('ascii',8,16),'WAVEfmt ')
  assert.equal(data.readUInt16LE(22),2)
  assert.equal(data.readUInt32LE(24),48000)
  assert.equal(data.readUInt16LE(34),16)
  assert.equal(data.readUInt32LE(40),4*audio.length)
  assert.equal(data.length,44+4*audio.length)
  for(const i of [0,5001,11011,48000,75053,95999])for(let c=0;c<2;c++)
    assert.ok(Math.abs(data.readInt16LE(44+4*i+2*c)/32768-audio.getChannelData(c)[i])<=.5/32768)
  assert.deepEqual(Buffer.from(files[path+'.glb']),Buffer.from(raw))
  assert.match(strFromU8(files[path+'.blood']),/name: "voice", domain: \.Audio, initial: true/)
  assert.match(strFromU8(files['bloodshot/README.txt']),/talk\.wav/)
  assert.equal(strFromU8(files['bloodshot/TERMS.txt']),'Keep with the take')
  const silent=unzipSync(shotBundle(raw,'talk'))
  assert.ok(!(path+'.wav' in silent))
  assert.match(strFromU8(silent[path+'.blood']),/name: "voice", domain: \.Audio, initial: false/)
  const mono=unzipSync(shotBundle(raw,'talk',null,{...audio,numberOfChannels:1}))
  assert.equal(mono[path+'.wav'].length,44+2*audio.length)
  for(const bad of [{numberOfChannels:3},{sampleRate:1},{length:180*48000+1},{length:1}])
    assert.throws(()=>shotBundle(raw,'talk',null,{...audio,...bad}),/channels|recording/)
  audio.getChannelData(1)[44]=NaN
  assert.throws(()=>shotBundle(raw,'talk',null,audio),/WAV/)
})

test('native --wav publishes complete studies, shares existing inputs and rolls back collisions',async t=>{
  const path=temp(t)
  const glb=await performanceGlb(),audio=testRecording(96007)
  const reference=unpack(shotBundle(glb,'alpha',null,audio),'alpha')
  const wav=Buffer.from(reference.files['bloodshot/src/examples/studies/alpha.wav'])
  writeFileSync(path('input.glb'),glb)
  writeFileSync(path('take.wav'),wav)
  const run=(ok,file,input='input.glb',audio='take.wav')=>
    cli(ok,'shot',path(input),path(file),'--wav',path(audio))
  run(true,'alpha.zip')
  const {files,source}=unpack(readFileSync(path('alpha.zip')),'alpha')
  assert.equal(source,reference.source)
  assert.match(source,/frames = std\.num\.max<u64>\(frames, 121\)/)
  assert.deepEqual(files,reference.files)
  run(true,'alpha.blood')
  assert.deepEqual(readFileSync(path('alpha.glb')),Buffer.from(glb))
  assert.deepEqual(readFileSync(path('alpha.wav')),wav)
  assert.equal(readFileSync(path('alpha.blood'),'utf8'),source)
  run(false,'alpha.zip')
  run(false,'alpha.blood')
  run(true,'take.blood')
  assert.deepEqual(readFileSync(path('take.wav')),wav)
  writeFileSync(path('input.wav'),wav)
  run(true,'input.blood','input.glb','input.wav')
  writeFileSync(path('taken.wav'),'keep')
  run(false,'taken.blood')
  assert.equal(readFileSync(path('taken.wav'),'utf8'),'keep')
  assert.ok(!existsSync(path('taken.glb'))&&!existsSync(path('taken.blood')))
  writeFileSync(path('taken.blood'),'keep')
  run(false,'taken.blood','input.glb','taken.wav')
  assert.equal(readFileSync(path('taken.blood'),'utf8'),'keep')
  writeFileSync(path('last.blood'),'keep')
  run(false,'last.blood')
  assert.ok(!existsSync(path('last.glb'))&&!existsSync(path('last.wav')))
  for(const [offset,value] of [[0,88],[20,3],[24,0],[32,8],[34,24],[40,0xff]]){
    const bad=Buffer.from(wav)
    bad[offset]=value
    writeFileSync(path('bad.wav'),bad)
    run(false,'bad.zip','input.glb','bad.wav')
    assert.ok(!existsSync(path('bad.zip')))
  }
  run(false,'bad.zip','input.glb','missing.wav')
  cli(false,'shot',path('input.glb'),path('bad.zip'),'--wav')
  cli(false,'shot',path('input.glb'),path('bad.zip'),'--audio',path('take.wav'))
  assert.ok(!existsSync(path('bad.zip')))
})

test('both exporters reject unsafe filenames, external resources, bad references and truncated GLBs',async t=>{
  const path=temp(t)
  const bytes=await performanceGlb()
  writeFileSync(path('source.glb'),bytes)
  for(const name of ['../export','a/b','test','bad-name','Model','tests','if','aux','a'.repeat(49),'x\nfn']){
    assert.throws(()=>shotBundle(bytes,name))
  }
  for(const name of ['bad-name','tests','reserved_tests','a'.repeat(49),'9']){
    cli(false,'shot',path('source.glb'),path(name+'.zip'))
    assert.ok(!existsSync(path(name+'.zip')))
  }
  const broken=[bytes.subarray(0,20),bytes.subarray(0,-4),new Uint8Array(32)]
  for(const change of [
    j=>j.animations[0].samplers[0].input=99999,j=>j.animations[0].channels[0].sampler=123,
    j=>j.animations[0].channels.push(j.animations[0].channels[0]),
    j=>j.animations[0].samplers[0].interpolation='INVALID',
    j=>j.skins[0].joints[1]=j.skins[0].joints[0],
    j=>j.nodes[0].children.push(j.scenes[0].nodes[1]),
    j=>j.nodes[0].rotation=[.1,.2,.3],j=>j.nodes[0].scale=[1,0,1],
    j=>j.materials[0].normalTexture={index:9999},j=>j.textures[0].sampler=9999,
    j=>j.meshes[1].primitives[0].attributes.JOINTS_2=7,
    j=>j.accessors[j.meshes[1].primitives[0].attributes.JOINTS_1].normalized=true,
    j=>delete j.meshes[1].primitives[0].attributes.WEIGHTS_0,
    j=>j.meshes[0].primitives[0].indices=99999,j=>j.meshes[0].primitives[0].material=99999,
    j=>j.accessors[0].count=16_777_217,j=>j.accessors[0].byteOffset=9999999,j=>j.accessors[0].count=0,
    j=>j.accessors.find(a=>a.sparse).sparse.values.byteOffset=9999999,
    j=>j.textures[0].source=99999,j=>j.materials[0].alphaMode='GHOST',
    j=>j.buffers[0].uri='external.bin',j=>j.images[0].uri='image.png',
    j=>j.images[0].bufferView=9999,j=>j.images[0].mimeType='image/webp',
    j=>j.scenes[0].nodes=[0,0],j=>j.nodes[0].children.push(0),
    j=>j.meshes[0].primitives[0].mode=1,j=>j.nodes[0].mesh=9999,
    j=>j.skins[0].joints.push(9999),j=>j.meshes[0].primitives[0].attributes.POSITION=9999,
    j=>j.bufferViews[0].byteLength=99999999,j=>j.extensionsRequired=['KHR_draco_mesh_compression']
  ]){
    const {json,bin}=chunks(bytes)
    change(json)
    broken.push(writeGlb(json,bin))
  }
  for(const b of broken){
    assert.throws(()=>shotBundle(b,'bad'))
    writeFileSync(path('bad.glb'),b)
    cli(false,'shot',path('bad.glb'),path('invalid.blood'))
    assert.ok(!existsSync(path('invalid.blood'))&&!existsSync(path('invalid.glb')))
  }
})

test('native film downloads honor both export dialogs and keep the applicable notices',async t=>{
  const prompts=[]
  const allowed=new Set()
  let hide=false
  for(const [name,value] of Object.entries({
    document:{body:{append(){}},createElement:()=>({
      setAttribute(field,label){if(field==='aria-label')prompts.push(label)},
      showModal(){queueMicrotask(()=>this.onclose())},remove(){},returnValue:'cancel'
    })},
    localStorage:{getItem:key=>key==='forma.ui.hideResearchHair'?JSON.stringify(hide):null},
    sessionStorage:{getItem:key=>allowed.has(key)?'accepted':null}
  })){
    const saved=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>{if(saved)Object.defineProperty(globalThis,name,saved);else delete globalThis[name]})
  }
  assert.equal(await posedExport(true,true),false)
  assert.deepEqual(prompts,['Character package terms'])
  allowed.add('humanoit.export.character.2026-12-10')
  assert.equal(await posedExport(true,true),false)
  assert.deepEqual(prompts,['Character package terms','Portrait hair terms'])
  allowed.add('humanoit.export.safe-hair.v1')
  hide=true
  await assert.rejects(posedExport(true,true),/research-only hair/)
  hide=false
  const exported=await posedExport(true,true)
  assert.deepEqual(exported.terms,{covered:true,kind:'glb'})
  const {files,glb}=unpack(exported.bytes,'model_01_posed_study')
  const terms=strFromU8(files['bloodshot/TERMS.txt'])
  assert.match(terms,/Epic Games/)
  assert.match(terms,/Internal noncommercial research only/)
  assert.match(chunks(glb).json.asset.copyright,/Epic Games/)
})
