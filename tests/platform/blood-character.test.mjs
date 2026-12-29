// Public, synthetic boundary tests for the Blood state and body codecs.
// Exercise real byte offsets and typed buffers without a character package.
import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {engine,request,withBytes} from '../../src/blood.js'
import {bodyMagic,faceMagic,stateType,readBodyState,readFaceState} from '../../src/state/binary.js'
import {fingerprint} from '../../src/state/source.js'
import {writeScanFace} from '../../src/state/scan-face.js'
import {normalized,configure,controls,poses} from '../../src/body/parameters.js'
import {readArchive} from '../../src/body/archive.js'

test('state readers respect typed view bounds and the little-endian archive tag',async()=>{
  const full=new Uint8Array(24).fill(21),view=full.subarray(3,11)
  const tag=new DataView(view.buffer,view.byteOffset,view.byteLength)
  for(const [magic,type,read] of [[bodyMagic,'body',readBodyState],[faceMagic,'face',readFaceState]]){
    tag.setUint32(0,magic,true)
    assert.equal(stateType(view),type)
    assert.equal(stateType(view.subarray(0,7)),null)
    assert.equal(stateType(full),null)
    assert.throws(()=>read(view),/Creator state/)
    assert.equal(await fingerprint(view),createHash('sha256').update(view).digest('hex'))
  }
  assert.equal(await fingerprint(new Uint8Array()),createHash('sha256').digest('hex'))
  const hashes=[{file:'Example.body',digest:'abc'}]
  assert.equal(request('state.name',{hashes,id:'abc',kind:'body'}),'Example')
  assert.equal(request('state.name',{hashes,id:'abc',kind:'face'}),null)
  assert.deepEqual(request('state.target',{hashes,preset:'ue:Example',kind:'body'}),
    {key:'presets/states/Example.body.gz',file:'Example.body',digest:'abc'})
})

test('HFIT versions preserve quantization order and reject invalid dental support, lengths and coordinates',()=>{
  const snapshot=Object.fromEntries(Object.entries({joints:870,head:24049,teeth:4246,eyeLeft:770,eyeRight:770})
    .map(([key,n])=>[key,new Float64Array(n*3)]))
  snapshot.joints[0]=9999.999999
  for(const [dental,eyes,version] of [[false,false,1],[true,false,2],[true,true,3]]){
    const result=writeScanFace(snapshot,dental,eyes)
    assert.equal(result.byteLength,8+30705*3*4)
    assert.deepEqual([...result.subarray(0,8)],[72,70,73,84,version,0,0,0])
    assert.equal(new DataView(result.buffer,result.byteOffset).getFloat32(8,true),10000)
  }
  assert.throws(()=>writeScanFace(snapshot,false,true),/Missing dental template/)
  assert.throws(()=>writeScanFace({...snapshot,teeth:[]}),/Invalid fitted teeth/)
  snapshot.joints[0]=-10000
  assert.throws(()=>writeScanFace(snapshot),/Invalid fitted joints/)
  snapshot.joints[0]=NaN
  assert.throws(()=>writeScanFace(snapshot),/Invalid fitted joints/)
})

function fmr(changes={}){
  const arrays={
    extension:['u8',2,1],base:['f32',0,220917],weights:['f32',0,589112],
    indices:['u32',0,441822],poseScales:['f32',0,3000],shapesScales:['f32',0,117],
    parents:['i16',0,127],uv:['f32',0,6],baseIndex:['u32',0,3],...changes
  }
  const text=new TextEncoder().encode(JSON.stringify({format:1,source:'test',arrays}))
  const size=(text.length+3)&~3
  const bytes=new Uint8Array(8+size+589112*4)
  const header=new DataView(bytes.buffer)
  header.setUint32(0,0x464d5231)
  header.setUint32(4,size,true)
  bytes.fill(32,8,8+size)
  bytes.set(text,8)
  return {bytes,size}
}

test('body archives retain extension arrays, typed view aliases and exact offsets after streaming',async()=>{
  const {bytes,size}=fmr()
  const progress=[]
  const result=await readArchive({bytes:gzipSync(bytes),onProgress:value=>progress.push(value)})
  assert.deepEqual(progress,[0,.93])
  assert.equal(Object.getPrototypeOf(result),null)
  assert.equal(result.source,'test')
  assert(result.parents instanceof Int16Array)
  assert(result.extension instanceof Uint8Array)
  assert.equal(result.base.byteOffset,8+size)
  assert.equal(result.weights.buffer,result.base.buffer)
  result.base[0]=7.25
  assert.equal(result.weights[0],7.25)
  assert.equal(result.extension[0],new Uint8Array(result.base.buffer)[8+size+2])
  const code=withBytes(bytes.subarray(0,8+size),(ptr,n)=>engine.humanoit_body_archive_table(ptr,n,bytes.length))
  assert.equal(code,size)
  for(const [changes,message] of [
    [{extension:['u16',1,1]},/Malformed model table/],
    [{extension:['u32',0,Number.MAX_SAFE_INTEGER]},/Malformed model table/],
    [{baseIndex:['u32',0,4]},/Unexpected MHR topology/],
  ])await assert.rejects(readArchive({bytes:gzipSync(fmr(changes).bytes)}),message)
})

test('Momentum parameters and pose coefficients cross the shared native and WASM interfaces',()=>{
  const tables=request('body.tables')
  assert.deepEqual(tables.controls,controls)
  assert.deepEqual(tables.poses,poses)
  assert(Object.isFrozen(controls)&&controls.every(Object.isFrozen))
  const v=normalized({frame:35,muscle:85,fullness:52,handSize:90})
  const p=new Float32Array(204).fill(99),id=new Float32Array(117).fill(99)
  assert.equal(configure(v,'squat',p,id),p)
  assert.equal(id[0],Math.fround(v.fullness*(v.fullness<0?2.48:1.87)-.2*v.muscle-.1))
  assert.equal(id[40],Math.fround(v.handSize))
  assert.equal(id[100],0)
  assert(p.every(Number.isFinite))
  assert.throws(()=>configure(v,'a',p.subarray(0,5),id),RangeError)
})

test('character calibration keeps fitted controls wide and rejects malformed mesh spans atomically',async()=>{
  const {morph}=await import('../../src/character/morph.js')
  const base=Float32Array.of(0,0,0),basis=Float32Array.of(1.25,2,-3)
  const knobs=Float64Array.of(0.29999999)
  const out=Float32Array.of(1,2,3,17)
  assert.equal(morph(base,[0,1],[0],basis,knobs,out),out)
  assert.deepEqual([...out],[...basis.map(x=>Math.fround(x*knobs[0])),17])
  assert.notEqual(out[0],Math.fround(basis[0]*Math.fround(knobs[0])))
  const before=out.slice()
  assert.throws(()=>morph(base,[0,2],[0],basis,knobs,out),RangeError)
  assert.deepEqual(out,before)
})

test('character JSON round trips a calibrated expression table, fitted age, and unknown metadata',async()=>{
  const {ageBody,ageHead}=await import('../../src/character/age.js')
  const {bindExpressions,expressionNames}=await import('../../src/character/expressions.js')
  const original={custom:{enabled:true},proportions:{waist:20},proportionVersion:1}
  const aged=ageBody(original,80)
  assert.equal(aged.proportionVersion,1)
  assert.equal(aged.proportions.waist,22)
  assert.equal(aged.custom,original.custom)
  assert.deepEqual(original.proportions,{waist:20})
  const head=ageHead({values:{earSize:25},anatomy:{left:{},right:{}}},80,{earSize:0})
  assert.equal(head.anatomy.ageFolds,100)
  assert.equal(head.values.earSize,55)
  const actions=Object.fromEntries(expressionNames.map(name=>[name,[[1,50000]]]))
  const poses=bindExpressions(['inactive','smile'],actions)
  assert.equal(poses.length,51)
  assert.deepEqual(poses.map(({name})=>name),expressionNames)
  assert(poses.every(({channels})=>channels.smile===.5))
  actions[expressionNames[0]].push([1,12])
  assert.throws(()=>bindExpressions(['inactive','smile'],actions),/Invalid expression input/)
})
