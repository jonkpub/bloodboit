// Character archives use little-endian numbers.
// Matrix data is Eigen column-major. File-facing functions accept only
// the pinned template dimensions, never an allocation requested by a file.
import {engine,withBytes,receive} from '../blood.js'
export const bodyMagic=0x8c3b5f5e,faceMagic=0x8c3b5f6e
export const vertices=54412,bones=342,model='0.5.0',faceModel='xB32EJPg'
export const lodCounts=[54412,13575,4597,1239]
export const faceCounts=[[38,1817],[54,1915],[53,1915],[50,1200],[41,1934],[54,2098],[53,2098],[45,3360],[44,3360],[56,2123],[56,2123],[82,2529],[82,2529],[69,4961],[40,879],[40,879],[75,11300],[46,1315],[52,1741],[64,3191],[52,1225],[52,1225]]
import {response,view,decoder} from './transfer.js'
const encoder=new TextEncoder()
const little=new Uint8Array(new Uint16Array([1]).buffer)[0]===1

function stateCall(input,capacity,run,consume){
  return withBytes(input,(start,n)=>receive(capacity,
    (out,cap)=>run(start,n,out,cap),
    bytes=>consume(response(bytes)),
    ()=>Error('Engine returned an invalid state response.')))
}

class PackWriter{
  data=new Uint8Array(65536)
  dv=new DataView(this.data.buffer)
  pos=0
  ensure(n){
    const need=this.pos+n
    if(need<=this.data.length)return
    let cap=this.data.length
    while(cap<need)cap*=2
    const next=new Uint8Array(cap)
    next.set(this.data.subarray(0,this.pos))
    this.data=next
    this.dv=new DataView(next.buffer)
  }
  u(n){this.ensure(4);this.dv.setUint32(this.pos,n,true);this.pos+=4}
  byte(n){this.ensure(1);this.dv.setUint8(this.pos,n);this.pos+=1}
  f(v){this.ensure(4);this.dv.setFloat32(this.pos,v,true);this.pos+=4}
  raw(bytes){this.ensure(bytes.length);this.data.set(bytes,this.pos);this.pos+=bytes.length}
  fvec(a){
    const values=a instanceof Float32Array?a:Float32Array.from(a)
    this.u(values.length)
    if(little)this.raw(new Uint8Array(values.buffer,values.byteOffset,values.byteLength))
    else for(let i=0;i<values.length;i++)this.f(values[i])
  }
  uvec(a){
    this.u(a.length)
    for(const k of a)this.u(k)
  }
  output(){return this.data.slice(0,this.pos)}
}

class PackReader{
  constructor(bytes){
    this.bytes=bytes
    this.dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    this.pos=0
  }
  remaining(){return this.bytes.length-this.pos}
  need(n){
    if(!Number.isSafeInteger(n)||n<0||n>this.remaining())
      throw Error('Engine returned an invalid state response.')
  }
  u(){this.need(4);const v=this.dv.getUint32(this.pos,true);this.pos+=4;return v}
  byte(){this.need(1);const v=this.bytes[this.pos];this.pos+=1;return v}
  f(){this.need(4);const v=this.dv.getFloat32(this.pos,true);this.pos+=4;return v}
  str(){const n=this.u();this.need(n);const v=decoder.decode(this.bytes.subarray(this.pos,this.pos+n));this.pos+=n;return v}
  fvec(){
    const n=this.u()
    this.need(n*4)
    const out=new Float32Array(n)
    if(little)new Uint8Array(out.buffer).set(this.bytes.subarray(this.pos,this.pos+n*4))
    else for(let i=0;i<n;i++)out[i]=this.dv.getFloat32(this.pos+i*4,true)
    this.pos+=n*4
    return out
  }
  uvec(){
    const n=this.u()
    this.need(n*4)
    const out=new Array(n)
    for(let i=0;i<n;i++)out[i]=this.dv.getUint32(this.pos+i*4,true)
    this.pos+=n*4
    return out
  }
  done(){
    if(this.pos!==this.bytes.length)throw Error('Engine returned an invalid state response.')
  }
}

function unpackBody(payload){
  const r=new PackReader(payload)
  const version=r.u()
  const gui=r.fvec()
  const count=r.u()
  if(count>Math.floor(r.remaining()/8))throw Error('Engine returned an invalid state response.')
  const targets=new Array(count)
  for(let i=0;i<count;i++){const name=r.str(),value=r.f();targets[i]=[name,value]}
  const v=r.fvec(),j=r.fvec(),seam=r.fvec(),positions=r.fvec(),joints=r.fvec(),axes=r.fvec()
  const delta=r.f(),floor=r.byte()===1,locks=r.uvec(),faceBlend=r.f()
  const faceState=r.byte()?r.fvec():null
  const scale=r.f(),evaluatePose=r.byte()===1,type=r.byte()
  r.done()
  return {version,gui,targets,v,j,seam,positions,joints,axes,delta,floor,locks,faceBlend,faceState,scale,evaluatePose,type}
}

function unpackFace(payload){
  const r=new PackReader(payload)
  const version=r.u()
  const count=r.u()
  if(count>Math.floor(r.remaining()/20))throw Error('Engine returned an invalid state response.')
  const patches=new Array(count)
  for(let i=0;i<count;i++){
    const scale=r.f(),center=r.fvec(),quaternion=r.fvec(),weights=r.fvec(),offsets=r.fvec()
    patches[i]={scale,center,quaternion,weights,offsets}
  }
  const points=r.fvec(),markers=r.uvec(),factor=r.f(),symmetry=r.byte()===1,evaluateBody=r.byte()===1
  const orientation=r.byte(),normals=r.fvec(),lods=r.uvec()
  r.done()
  return {version,patches,points,markers,factor,symmetry,evaluateBody,orientation,normals,lods}
}

function packBody(s){
  const w=new PackWriter()
  w.u(s.version)
  w.fvec(s.gui)
  w.u(s.targets.length)
  for(const [name,value] of s.targets){
    const bytes=encoder.encode(name)
    w.u(bytes.length);w.raw(bytes);w.f(value)
  }
  w.fvec(s.v);w.fvec(s.j);w.fvec(s.seam);w.fvec(s.positions);w.fvec(s.joints);w.fvec(s.axes)
  w.f(s.delta);w.byte(s.floor);w.uvec(s.locks);w.f(s.faceBlend)
  const hasFace=s.faceState?1:0
  w.byte(hasFace)
  if(hasFace)w.fvec(s.faceState)
  w.f(s.scale);w.byte(s.evaluatePose);w.byte(s.type)
  return w.output()
}

function packFace(s){
  const w=new PackWriter()
  w.u(s.version)
  w.u(s.patches.length)
  for(const p of s.patches){
    w.f(p.scale)
    w.fvec(p.center);w.fvec(p.quaternion);w.fvec(p.weights);w.fvec(p.offsets)
  }
  w.fvec(s.points);w.uvec(s.markers)
  w.f(s.factor);w.byte(s.symmetry);w.byte(s.evaluateBody);w.byte(s.orientation)
  w.fvec(s.normals);w.uvec(s.lods)
  return w.output()
}

export function stateType(input){
  const a=view(input)
  const head=a.length>8?a.subarray(0,8):a
  return withBytes(head,(start,n)=>{
    const kind=engine.humanoit_state_type(start,n)
    return kind===1?'body':kind===2?'face':null
  })
}
// The body identity appends the body type after the shape data.
export function readBodyState(data){
  const a=view(data)
  if(a.length>6e6||!little)throw Error('Unsupported or damaged Creator state · buffer length')
  return stateCall(a,Math.max(64,a.length+64),
    (start,n,out,cap)=>engine.humanoit_state_read_body(start,n,out,cap),
    unpackBody)
}
export function writeBodyState(s){
  const packed=packBody(s)
  return stateCall(packed,Math.max(1024,packed.length+1024),
    (start,n,out,cap)=>engine.humanoit_state_write_body(start,n,out,cap),
    payload=>new Uint8Array(payload))
}
// The mesh wrapper appends orientation, normals and LOD counts.
export function readFaceState(data){
  const a=view(data)
  if(a.length>6e6||!little)throw Error('Unsupported or damaged Creator state · buffer length')
  return stateCall(a,Math.max(64,a.length+64),
    (start,n,out,cap)=>engine.humanoit_state_read_face(start,n,out,cap),
    unpackFace)
}
export function writeFaceState(s){
  const packed=packFace(s)
  return stateCall(packed,Math.max(1024,packed.length+1024),
    (start,n,out,cap)=>engine.humanoit_state_write_face(start,n,out,cap),
    payload=>new Uint8Array(payload))
}
