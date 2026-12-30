// Independent of the character packs. Use Node to read the native writer's
// output in the same WebAssembly module that Hand Studio loads in a worker.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {unzipSync,unzlibSync} from 'fflate'
import {request} from '../../src/blood.js'
import {handFile,readHand,handHistory} from '../../src/hands/files.js'

const binary=fileURLToPath(new URL('../../output/humanoit'+(process.platform==='win32'?'.exe':''),import.meta.url))
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
function cli(...args){
  const r=spawnSync(binary,['hand',...args],{encoding:'utf8'})
  assert.equal(r.status,0,r.error?.message||r.stderr)
  return r.stdout
}
function reject(...args){
  const r=spawnSync(binary,['hand',...args],{encoding:'utf8'})
  assert.ifError(r.error)
  assert.ok(r.status>0,`unexpected success or crash: ${args[0]}`)
}
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'bloodboit-hand-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return filename=>join(dir,filename)
}

function glb(bytes){
  const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const size=b.readUInt32LE(12)
  assert.equal(b.readUInt32LE(0),0x46546c67)
  assert.equal(b.readUInt32LE(4),2)
  assert.equal(b.readUInt32LE(8),bytes.length)
  assert.equal(b.readUInt32LE(16),0x4e4f534a)
  assert.equal(b.readUInt32LE(20+size),b.length-28-size)
  assert.equal(b.readUInt32LE(24+size),0x004e4942)
  const doc=JSON.parse(text(b.subarray(20,20+size)))
  const raw=b.subarray(28+size)
  assert.equal(doc.buffers.length,1)
  assert.equal(doc.buffers[0].byteLength,raw.length)
  assert.equal(doc.buffers[0].uri,undefined)
  assert.equal(doc.extras.landmarkNames.length,21)
  assert.equal(doc.extras.landmarks.length,21)
  const accessor=index=>{
    const item=doc.accessors[index],view=doc.bufferViews[item.bufferView]
    const Type=item.type==='VEC3'?Float32Array:Uint32Array
    assert.equal(item.componentType,Type===Float32Array?5126:5125)
    assert.equal(view.byteLength,4*item.count*(item.type==='VEC3'?3:1))
    assert.ok(view.byteOffset+view.byteLength<=raw.length)
    return new Type(raw.buffer,raw.byteOffset+view.byteOffset,view.byteLength/4)
  }
  return {doc,raw,parts:doc.meshes[0].primitives.map(primitive=>({
    p:accessor(primitive.attributes.POSITION),n:accessor(primitive.attributes.NORMAL),
    t:accessor(primitive.indices)
  }))}
}

function closedSurface({p,n,t},expectedComponents){
  assert.equal(p.length,n.length)
  const count=p.length/3
  assert.ok(count>100&&t.length%3===0)
  const parents=Uint32Array.from({length:count},(_,i)=>i)
  function root(i){
    while(i!==parents[i]){parents[i]=parents[parents[i]];i=parents[i]}
    return i
  }
  const edges=new Set()
  for(let i=0;i<p.length;i+=3){
    if(!Number.isFinite(p[i]+p[i+1]+p[i+2]))assert.fail('nonfinite position')
    if(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)>1e-5)assert.fail('invalid vertex normal')
  }
  for(let i=0;i<t.length;i+=3){
    for(let j=0;j<3;j++){
      const a=t[i+j],b=t[i+(j+1)%3]
      if(a===b||a>=count||b>=count||edges.has(a*count+b))assert.fail('invalid or repeated oriented edge')
      edges.add(a*count+b)
      parents[root(a)]=root(b)
    }
  }
  for(const edge of edges){
    if(!edges.has(edge%count*count+Math.floor(edge/count)))assert.fail('boundary edge')
  }
  assert.equal(new Set(parents.map((_,i)=>root(i))).size,expectedComponents)
}

function checkPng(data){
  const p=Buffer.from(data)
  assert.deepEqual([...p.subarray(0,8)],[137,80,78,71,13,10,26,10])
  assert.equal(p.readUInt32BE(16),1024)
  assert.equal(p.readUInt32BE(20),1024)
  assert.equal(p[24],8)
  assert.equal(p[25],6)
  const compressed=[]
  for(let k=8;k<p.length;){
    const n=p.readUInt32BE(k)
    assert.ok(k+12+n<=p.length)
    if(p.toString('ascii',k+4,k+8)==='IDAT')compressed.push(p.subarray(k+8,k+8+n))
    k+=n+12
  }
  const pixels=unzlibSync(Buffer.concat(compressed))
  assert.equal(pixels.length,1024*4097)
  let solid=0,partial=0
  for(let y=0;y<1024;y++){
    assert.equal(pixels[4097*y],0)
    for(let x=0;x<1024;x++){
      const a=pixels[4097*y+4*x+4]
      if(a===255)solid++
      else if(a>0)partial++
      if(x===0||x===1023||y===0||y===1023)assert.equal(a,0)
    }
  }
  assert.ok(solid>50000&&partial>300)
}

test('native hand files round trip through the browser with landmarks, materials and an explicit zero',t=>{
  const path=temp(t),recipe=path('palm.hand.json'),mesh=path('palm.glb')
  cli('new',recipe,'--preset','fan','--side','left','--skin','#934f32','--set','fingerSpread','0',
    '--set','indexLength','7.5','--nail-edge','2','--resolution','2.1')
  const d=readHand(readFileSync(recipe))
  assert.equal(d.controls.fingerSpread,0)
  assert.equal(d.side,'left')
  assert.deepEqual(JSON.parse(cli('controls')),request('hands.controls'))
  assert.equal(request('hands.controls').length,122)
  cli('export',recipe,mesh)
  const bytes=readFileSync(mesh)
  const padded=Buffer.concat([Buffer.of(1,2,3),bytes,Buffer.of(4)])
  assert.deepEqual(readHand(padded.subarray(3,-1)),d)
  const {doc,parts}=glb(bytes)
  assert.deepEqual(doc.extras.bloodboit,d)
  assert.deepEqual(doc.materials.map(m=>m.name),['Skin','Nails'])
  const info=JSON.parse(cli('inspect',mesh))
  assert.deepEqual(info.names,doc.extras.landmarkNames)
  assert.deepEqual(info.joints,doc.extras.landmarks)
  const browser=glb(handFile(d,'glb'))
  assert.deepEqual(browser.doc.extras.bloodboit,d)
  for(const [i,part] of parts.entries()){
    closedSurface(part,i?5:1)
    const other=browser.parts[i]
    assert.deepEqual(part.t,other.t)
    for(const key of ['p','n'])for(let j=0;j<part[key].length;j++){
      if(!(Math.abs(part[key][j]-other[key][j])<1e-5))assert.fail(`native/WASM mismatch in ${key} at ${j}`)
    }
  }
  cli('edit',mesh,path('next.json'),'--side','right','--reset','fingerSpread','--nails','off')
  const next=readHand(readFileSync(path('next.json')))
  assert.equal(next.controls.fingerSpread,undefined)
  assert.equal(next.controls.indexLength,7.5)
  assert.equal(glb(handFile(next,'glb')).parts.length,1)
  assert.throws(()=>readHand(padded))
  assert.throws(()=>readHand(Buffer.from('{"format":"bloodboit.hand/1","unknown":true}')))
})

test('every preset has a single closed skin and five independent nail plates',()=>{
  const presets=request('hands.presets')
  assert.deepEqual(presets,['neutral','relaxed','open','fan','pinch','ok','point','hold','fist'])
  for(const preset of presets){
    const d={...request('hands.new'),preset}
    const {parts,doc}=glb(handFile(d,'glb'))
    assert.equal(doc.extras.bloodboit.preset,preset)
    closedSurface(parts[0],1)
    closedSurface(parts[1],5)
  }
})

test('the CLI, browser ZIP and source request all frame the OK circle from its palm side',t=>{
  const path=temp(t)
  for(const side of ['left','right']){
    const name='circle_'+side,recipe=path(name+'.json')
    cli('new',recipe,'--preset','ok','--side',side,'--resolution','2.6')
    const design=readHand(readFileSync(recipe))
    cli('shot',recipe,path(name+'.blood'))
    const source=readFileSync(path(name+'.blood'),'utf8')
    const bundle=unzipSync(handFile(design,'bundle',name))
    assert.equal(source,request('hands.shot',{name,design}))
    assert.equal(source,text(bundle['bloodshot/src/examples/studies/'+name+'.blood']))
    assert.ok(source.includes(`name: "yaw", domain: .Camera, initial: ${side==='left'?144:-144}.0,`))
    assert.ok(!source.includes('__YAW__'))
  }
})

test('a ZIP contains editable Blood, a Bloodshot film and a portable image timeline',t=>{
  const path=temp(t),recipe=path('study.json')
  cli('new',recipe,'--preset','pinch','--resolution','2.4','--set','thumbReach','-1.2')
  const design=readHand(readFileSync(recipe))
  cli('bundle',recipe,path('pinch_a.zip'))
  cli('timeline',recipe,path('pinch_a.json'))
  cli('shot',recipe,path('pinch_a.blood'))
  cli('blood',recipe,path('custom.blood'),'studio.prop')
  assert.equal(readFileSync(path('custom.blood'),'utf8'),text(handFile(design,'blood','custom','studio.prop')))
  const native=unzipSync(readFileSync(path('pinch_a.zip')))
  const web=unzipSync(handFile(design,'bundle','pinch_a'))
  const study='bloodshot/src/examples/studies/pinch_a'
  const source='native/blood/studio/pinch_a.blood'
  const film=study+'.blood'
  const project='bloodshot/pinch_a.json'
  const plate='bloodshot/pinch_a.png'
  const members=['README.txt','pinch_a.hand.json','native/workspace.blood','native/blood/studio/package.blood',
    'native/package.lock','native/blood/write_hand/package.blood','native/blood/write_hand/main.blood',
    'native/blood/studio/model_tests.blood',source,film,study+'.glb',project,plate]
  for(const files of [native,web]){
    assert.deepEqual(Object.keys(files).sort(),members.sort())
    const workspace=text(files['native/workspace.blood'])
    const checkout=readFileSync(new URL('../../workspace.blood',import.meta.url),'utf8')
    const pinLine=checkout.match(/toolchain: "[0-9.]+"/)?.[0]
    assert.ok(pinLine&&workspace.includes(pinLine),'exported studio compiler pin matches this checkout')
    const studio=text(files['native/blood/studio/package.blood'])
    const lock=text(files['native/package.lock'])
    const pin=/rev: "([0-9a-f]{40})"/.exec(studio)?.[1]
    assert.match(workspace,/members: \["blood\/studio", "blood\/write_hand"\]/)
    assert.match(studio,/url: "https:\/\/github.com\/jonkpub\/bloodboit\.git"/)
    assert.ok(pin&&lock.includes(`commit: "${pin}"`))
    assert.match(lock,/hash: "blake3:[0-9a-f]{64}"/)
    assert.match(text(files['native/blood/write_hand/main.blood']),/studio\.pinch_a_glb\(\)/)
    assert.match(text(files['native/blood/studio/model_tests.blood']),/pinch_a_model\(\)/)
    assert.match(text(files['README.txt']),/blood --frozen run write_hand\.main/)
    assert.deepEqual(readHand(files['pinch_a.hand.json']),design)
    assert.deepEqual(readHand(files[study+'.glb']),design)
    assert.match(text(files[source]),/pub fn pinch_a_model\(\) -> Option<humanoit\.hands\.Hand>/)
    assert.match(text(files[film]),/namespace bloodshot\.pinch_a/)
    assert.ok(text(files[film]).includes('src/examples/studies/pinch_a.glb'))
    assert.equal(text(files[film]),readFileSync(path('pinch_a.blood'),'utf8'))
    assert.equal(text(files[project]),readFileSync(path('pinch_a.json'),'utf8'))
    const edit=JSON.parse(text(files[project]))
    assert.equal(edit.media.hand,'pinch_a.png')
    assert.equal(edit.clips[0].duration,144)
    assert.equal(edit.clips[0].src,'hand')
    assert.equal(edit.rate,'60')
    checkPng(files[plate])
  }
  assert.ok(readFileSync(path('pinch_a.glb')).equals(native[study+'.glb']))
  assert.ok(readFileSync(path('pinch_a.png')).equals(native[plate]))
})

test('bad names, malformed recipes and existing sidecars never overwrite user files',t=>{
  const path=temp(t),input=path('initial.json')
  cli('new',input)
  const original=readFileSync(input)
  reject('new',input,'--preset','point')
  assert.deepEqual(readFileSync(input),original)
  for(const args of [['--set','gripp','20'],['--set','grip','101'],['--resolution','0'],['--side','both']]){
    reject('new',path('bad.json'),...args)
    assert.ok(!existsSync(path('bad.json')))
  }
  reject('bundle',input,path('name-with-spaces.zip'))
  reject('blood',input,path('package.blood'),'studio')
  reject('blood',input,path('ok.blood'),'studio\npub fn surprise() {}')
  assert.ok(!existsSync(path('ok.blood')))
  for(const [action,a,b] of [['shot','blood','glb'],['timeline','json','png']]){
    writeFileSync(path(`taken.${b}`),'old')
    reject(action,input,path(`taken.${a}`))
    assert.equal(readFileSync(path(`taken.${b}`),'utf8'),'old')
    assert.ok(!existsSync(path(`taken.${a}`)))
  }
  assert.throws(()=>handFile(request('hands.new'),'bundle','../escape'))
})

test('studio history groups drag events, preserves side and shape across poses and rejects invalid imports',()=>{
  const h=handHistory()
  for(let value=1;value<=5;value++)h.change({field:'set',text:'indexLength',value},'indexLength')
  h.finish()
  assert.ok(h.undo())
  assert.deepEqual(h.design.controls,{})
  assert.ok(!h.canUndo&&h.canRedo)
  h.redo()
  h.change({field:'side',text:'left'})
  h.change({field:'set',text:'grip',value:0})
  h.change({field:'preset',text:'hold'})
  assert.equal(h.design.side,'left')
  assert.deepEqual(h.design.controls,{indexLength:5})
  h.undo()
  assert.equal(h.design.controls.grip,0)
  const before=h.design
  assert.throws(()=>h.open(Buffer.from('{"format":"another.file/1"}')))
  assert.throws(()=>h.change({field:'set',text:'wristWidth',value:123}))
  assert.strictEqual(h.design,before)
  h.change({field:'nails',enabled:false})
  assert.equal(h.canRedo,false)
})
