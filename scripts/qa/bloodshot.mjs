// Integration gate for an already configured Bloodshot checkout. The new
// films and every build artifact live under an isolated temporary root.
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {unzipSync} from 'fflate'
import {handFile} from '../../src/hands/files.js'
import {shotBundle,assemblyStudies} from '../../src/bloodshot.js'
import {chunks,writeGlb} from '../../src/rig/sparse.js'
import {gestures} from '../../tests/fixtures/shot-reference.mjs'
import {performanceGlb,posedExport,testRecording} from '../../tests/fixtures/bloodshot.mjs'
import {editorRig} from '../../tests/fixtures/bloodshot-editor.mjs'
import {figureGlb} from '../../tests/fixtures/bloodshot-rig.mjs'
import {compareRig,compareActor,compareEditor} from './bloodshot-samples.mjs'

const configured=process.env.BLOODSHOT_ROOT
if(!configured)throw Error('Set BLOODSHOT_ROOT to a configured Bloodshot checkout. See docs/bloodshot.md.')
const root=resolve(configured)
for(const path of ['pkg/abi/package.blood','src/package.blood','scripts/bloodshot','workspace.blood'])
  if(!existsSync(join(root,path)))throw Error('Missing '+path+' in BLOODSHOT_ROOT. Finish Bloodshot setup first.')
const cwd=mkdtempSync(join(tmpdir(),'bloodboit-shot-'))
const studies=join(cwd,'src/examples/studies')
const env={...process.env,BLOOD_TOOLCHAIN:'0.0.23'}
const pin=readFileSync(join(root,'scripts/BLOOD_SHA'),'utf8').trim().slice(0,9)
const local=join(root,'.toolchain','blood-0.0.23-'+pin,'bin','blood')
const installed=join(homedir(),'.blood','toolchains','v0.0.23','blood')
if(!env.BLOOD_BIN)env.BLOOD_BIN=[local,installed].find(existsSync)??'blood'
const run=(exe,...args)=>execFileSync(exe,args,{cwd,env,maxBuffer:64*1024*1024})
function report(exe,...args){
  const text=run(exe,...args).toString()
  const line=text.split('\n').findLast(s=>s.startsWith('{'))
  assert.ok(line,`Expected a Bloodshot report: ${text.slice(-400)}`)
  return JSON.parse(line)
}
const script='./scripts/bloodshot'
const asset=name=>join(studies,name+'.glb')
function install(bytes,name){
  const files=unzipSync(bytes)
  for(const suffix of ['.blood','.glb']){
    const file=name+suffix
    writeFileSync(join(studies,file),files['bloodshot/src/examples/studies/'+file],{flag:'wx'})
  }
  return readFileSync(asset(name))
}
function check(name,frames,flags=[],subjects=['Model']){
  const verify=report(script,'verify',name,'--json',...flags)
  assert.equal(verify.clean,true,JSON.stringify(verify.first_defect))
  assert.equal(verify.frames,frames)
  const scout=report('./target/'+name,'--scout',...flags)
  for(const subject of subjects){
    const model=scout.subjects.find(s=>s.subject===subject)
    assert.ok(model,`${name}: missing scout subject ${subject}`)
    assert.equal(model.frames,frames)
    assert.equal(model.in_frame,frames)
    assert.ok(!model.behind_eye)
    console.log(`${name} ${flags.join(' ')} · ${subject}: ${frames} frames clean, ${model.min_margin_px.toFixed(1)} px minimum margin`)
  }
}
function sampler(name){
  return (clip,times)=>run('./target/shot_sample',asset(name),JSON.stringify({clip,times}))
}
function reject(bytes,expected){
  const path=join(cwd,'target','invalid.glb')
  writeFileSync(path,bytes)
  const r=spawnSync('./target/shot_sample',[path,'{"clip":1,"times":[0]}'],{cwd,env,encoding:'utf8'})
  assert.ifError(r.error)
  assert.equal(r.status,1,'Malformed input must return a diagnostic without crashing')
  assert.match(r.stderr,expected)
}
// A sparse morph can override a dense base accessor. Add one nonzero base
// entry at a vertex that is already overridden. A second, implicit all-zero
// target uses no buffer view. Neither change should move a sampled vertex.
function overlayMorphs(bytes){
  const {json,bin}=chunks(bytes)
  const shape=json.accessors.find(a=>a.sparse)
  const ids=shape.sparse.indices
  const start=(json.bufferViews[ids.bufferView].byteOffset??0)+(ids.byteOffset??0)
  const width=({5121:1,5123:2,5125:4})[ids.componentType]
  const first=Buffer.from(bin.buffer,bin.byteOffset,bin.byteLength).readUIntLE(start,width)
  const base=Buffer.alloc(12*shape.count)
  base.writeFloatLE(.7,first*12)
  shape.bufferView=json.bufferViews.length
  json.bufferViews.push({buffer:0,byteOffset:bin.length,byteLength:base.length})
  json.buffers[0].byteLength=bin.length+base.length
  const id=json.accessors.indexOf(shape)
  const primitive=json.meshes.flatMap(m=>m.primitives).find(p=>p.targets?.some(t=>t.POSITION===id))
  primitive.targets.find(t=>t.POSITION===id).NORMAL=json.accessors.length
  json.accessors.push({componentType:5126,type:'VEC3',count:shape.count})
  // An unused skin can point into a different scene. Do not evaluate it or
  // renumber the selected palette. Exercise both sides of the live skin.
  const alien=json.nodes.length
  json.nodes.push({name:'Unused joint'})
  json.scenes.push({nodes:[alien]})
  for(const node of json.nodes)if(node.skin!==undefined)node.skin++
  json.skins.unshift({joints:[alien]})
  json.skins.push({joints:[alien]})
  return writeGlb(json,Buffer.concat([bin,base]))
}

function checkBadStreams(bytes){
  for(const [change,diagnostic] of [
    [(j,b)=>b.writeFloatLE(NaN,j.bufferViews[j.accessors[j.animations[0].samplers[0].input].bufferView].byteOffset??0),/Non-finite/],
    [j=>j.accessors[j.animations[0].samplers[0].input].count=0,/accessor/],
    [j=>j.animations[0].samplers[0].interpolation='SMOOTH',/interpolation/],
    [j=>j.animations[0].channels[0].target.node=9999999,/animation target/],
    [j=>j.animations[0].channels=[],/Empty animation/],
    [j=>j.skins[0].joints[1]=j.skins[0].joints[0],/Duplicate joint/],
    [j=>j.skins[0].inverseBindMatrices=9999999,/accessor/],
    [j=>j.meshes[1].primitives[0].attributes.JOINTS_0=9999999,/attribute/],
    [j=>j.meshes[1].primitives[0].attributes.JOINTS_3=7,/consecutive/],
    [j=>j.accessors[j.animations[0].samplers[0].input].count=16777217,/accessor/],
    [j=>delete j.accessors[j.meshes[1].primitives[0].attributes.NORMAL].bufferView,/attribute/],
    [j=>j.nodes[0].scale=[0,1,1],/Singular/],
    [j=>j.nodes[0].rotation=[1,1,1,1],/quaternion/],
    [j=>j.nodes[0].matrix=Array(16).fill(0),/matrix|affine/],
    [j=>j.bufferViews[0].byteStride=1024,/view/],
    [j=>j.animations[0].channels.push(j.animations[0].channels[0]),/duplicate/],
    [j=>j.accessors[j.animations[0].samplers[0].output].count=1,/samples/],
    [j=>j.accessors[j.animations[0].samplers[0].output].byteOffset=9999999,/overrun/],
    [j=>j.accessors.find(a=>a.sparse).sparse.indices.byteOffset=9999999,/overrun/],
    [j=>delete j.meshes[1].primitives[0].attributes.WEIGHTS_0,/WEIGHTS/],
    [j=>j.extensionsRequired=['UNKNOWN_compression'],/extension/],
    [j=>j.nodes[0].children.push(0),/repeated/]
  ]){
    const {json,bin}=chunks(bytes)
    const payload=Buffer.from(bin)
    change(json,payload)
    reject(writeGlb(json,payload),diagnostic)
  }
}
function stills(name,frames){
  run('./target/'+name,'--stills','target/'+name+'-stills','--at',frames.map(n=>'f'+n).join(','),
    '--size','480x320',...(['cast_study','reply'].includes(name)?[]:['--set','orbit=0']),'--json')
  const images=frames.map(n=>readFileSync(join(cwd,'target',name+'-stills','f'+n+'.png')))
  for(const b of images)assert.equal(b.subarray(1,4).toString(),'PNG')
  assert.ok(!images[0].equals(images[1]),'Locked camera should see movement')
}
function recordedTake(glb){
  const name='test_take'
  const zip=shotBundle(glb,name,null,testRecording(96007))
  install(zip,name)
  const wav=Buffer.from(unzipSync(zip)['bloodshot/src/examples/studies/'+name+'.wav'])
  const path=join(studies,name+'.wav')
  const exe='./target/'+name
  run(script,'build',name)
  const missing=spawnSync(exe,['--lint','--json'],{cwd,env,encoding:'utf8'})
  assert.equal(missing.status,1)
  assert.match(missing.stderr,/Keep the WAV/)
  assert.equal(report(exe,'--lint','--json','--set','voice=false').audio_qa,null)
  writeFileSync(path,wav,{flag:'wx'})
  const qa=report(exe,'--lint','--json')
  assert.ok(qa.clean&&qa.audio_qa?.passed)
  const padded=96800
  assert.equal(qa.frames,121)
  assert.equal(qa.audio_qa.frames,padded)
  for(const db of [0,-6]){
    run(exe,'--set','gain='+db,'--audio-out','target/mix.wav')
    const mix=readFileSync(join(cwd,'target/mix.wav'))
    assert.equal(mix.length,44+4*padded)
    const gain=10**(db/20)
    for(let p=44;p<wav.length;p+=2)
      assert.ok(Math.abs(mix.readInt16LE(p)-gain*wav.readInt16LE(p))<=2,'Shifted or changed PCM sample at byte '+p)
    // Bloodshot's 16-bit writer applies deterministic TPDF dither even
    // to the trailing silence. It can move digital zero by one PCM unit.
    for(let p=wav.length;p<mix.length;p+=2)
      assert.ok(Math.abs(mix.readInt16LE(p))<=1,'Unexpected signal after the final sample')
  }
  console.log('Recorded take · 96,007 stereo frames aligned at 48 kHz, 0 dB and −6 dB, 793 frames of padding')
}

function staticHand(){
  const name='still_hand'
  const bytes=handFile({...gestures[0].design,preset:'fist'},'bundle',name)
  const files=unzipSync(bytes)
  install(bytes,name)
  for(const suffix of ['.png','.json']){
    const leaf=name+suffix
    writeFileSync(join(cwd,'target',leaf),files['bloodshot/'+leaf],{flag:'wx'})
  }
  check(name,144,[],['Hand'])
  run(script,'project','validate','target/'+name+'.json','--preflight')
}
function timeline(name){
  const file='target/'+name
  run('./target/'+name,'--render',file+'.mp4','--size','320x180','--no-audio','--json')
  run(script,'project','init',file+'.mp4','--rate','60','--size','320x180','-o',file+'.json')
  run(script,'project','validate',file+'.json','--preflight')
  const doc=JSON.parse(readFileSync(join(cwd,file+'.json'),'utf8'))
  assert.equal(doc.clips[0].duration,144)
  console.log(name+' · rendered and preflighted as a 144-frame Bloodshot timeline')
}

try{
  for(const entry of ['src','scripts','pkg','tools','workspace.blood','blood-lint.json']){
    cpSync(join(root,entry),join(cwd,entry),{recursive:true,filter:p=>p!==join(root,'src','examples','studies')})
  }
  mkdirSync(studies,{recursive:true})
  mkdirSync(join(cwd,'target'),{recursive:true})
  staticHand()
  const hands=gestures.map(({design,target})=>{
    const name='study_'+target
    return {name,bytes:install(handFile(design,'motion',name,'studio',target),name)}
  })
  const actor=install(shotBundle(await performanceGlb(),'test_actor'),'test_actor')
  const posed=await posedExport()
  install(posed.bytes,posed.name.slice(0,-4))
  const film=readFileSync(join(studies,'study_pinch.blood'),'utf8')
  const end=film.lastIndexOf('pub fn main()')
  assert.ok(end>0)
  const probe=readFileSync(new URL('bloodshot-probe.blood',import.meta.url),'utf8')
  writeFileSync(join(studies,'shot_sample.blood'),film.slice(0,end).replaceAll('study_pinch','shot_sample')+probe)
  run(script,'build','shot_sample')
  for(const {name,bytes} of hands)await compareRig(bytes,sampler(name),name)
  for(const profile of [undefined,'mixamo','mixamoColon','godot','ue5']){
    const name='figure_'+(profile?.toLowerCase()??'full')
    const bytes=install(shotBundle(await figureGlb(profile),name),name)
    await compareRig(bytes,sampler(name),name)
  }
  compareActor(actor,sampler('test_actor'))
  const overlay=overlayMorphs(actor)
  shotBundle(overlay,'overlay')
  writeFileSync(asset('overlay'),overlay)
  compareActor(overlay,sampler('overlay'))
  checkBadStreams(actor)
  for(const mode of ['take','reel','game']){
    const name='editor_'+mode
    const bytes=install(shotBundle(await editorRig(mode),name),name)
    compareEditor(bytes,sampler(name),mode)
    if(mode==='take')recordedTake(bytes)
  }
  // An assembly stores one GLB per model, shared with the sibling film.
  const assembly={'character.glb':readFileSync(asset(posed.name.slice(0,-4))),
    'animation.glb':readFileSync(asset('editor_take'))}
  Object.assign(assembly,assemblyStudies(assembly))
  for(const name of ['character','animation']){
    for(const ext of ['.blood','.glb'])writeFileSync(join(studies,name+ext),assembly[name+ext],{flag:'wx'})
    check(name,name==='character'?144:120)
  }
  check('editor_game',144)
  check('editor_reel',2142)
  const duplicates=chunks(actor)
  duplicates.json.nodes.find(n=>n.name==='Fade').name='Marker'
  writeFileSync(join(cwd,'target','duplicates.glb'),writeGlb(duplicates.json,duplicates.bin))
  const badSkin=chunks(actor)
  delete badSkin.json.meshes[1].primitives[0].attributes.WEIGHTS_0
  writeFileSync(join(cwd,'target','bad_skin.glb'),writeGlb(badSkin.json,badSkin.bin))
  cpSync(new URL('bloodshot-cast.blood',import.meta.url),join(studies,'cast_study.blood'))
  check('cast_study',60,[],['Forward','Reverse'])
  for(const {name} of hands)check(name,144,['--set','orbit=0'])
  check('study_pinch',144,['--size','720x1280'])
  check('figure_full',144)
  check('figure_godot',144)
  cpSync(new URL('../../examples/bloodshot/reply.blood',import.meta.url),join(studies,'reply.blood'))
  // Compile the reusable example with the same exported, full-size GLB.
  const solo=readFileSync(asset('figure_full'))
  install(shotBundle(solo,'wave_study'),'wave_study')
  check('reply',240,['--size','960x600'],['Call','Answer'])
  check('test_actor',120)
  check('test_actor',60,['--set','clip=2'])
  check('test_actor',120,['--set','clip=3'])
  check('test_actor',144,['--set','clip=0','--set','yaw=180'])
  check(posed.name.slice(0,-4),144)
  const bad=spawnSync('./target/test_actor',['--scout','--set','clip=4'],{cwd,env,encoding:'utf8'})
  assert.equal(bad.status,1)
  assert.match(bad.stderr,/No such animation/)
  if(process.argv.includes('--render')){
    stills('study_pinch',[0,72])
    stills('test_actor',[0,60])
    stills('cast_study',[0,45])
    stills('reply',[54,169])
    stills('figure_godot',[0,72])
    timeline('study_pinch')
  }
}finally{
  rmSync(cwd,{recursive:true,force:true})
}
