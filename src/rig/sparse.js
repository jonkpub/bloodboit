// glTF 2.0 sparse VEC3 accessors avoid carrying millions of zeroes for
// lower-body vertices in a morph target that moves a single eyelid.
import {engine,withBytes,receive} from '../blood.js'
const encoder=new TextEncoder()
const word=(a,i)=>new DataView(a.buffer,a.byteOffset,a.byteLength).getUint32(i,true)
export function chunks(a){
  const n=word(a,12),start=n+28
  if(word(a,0)!==0x46546c67||word(a,4)!==2||word(a,8)!==a.length||word(a,16)!==0x4e4f534a||word(a,start-4)!==0x004e4942||word(a,start-8)+start!==a.length)throw Error('Invalid binary glTF output.')
  const json=JSON.parse(new TextDecoder().decode(a.subarray(20,20+n)))
  return {json,bin:a.subarray(start)}
}
export function writeGlb(json,bin){
  const jsonBytes=encoder.encode(JSON.stringify(json))
  const data=bin instanceof Uint8Array?bin:new Uint8Array(bin)
  return withBytes(jsonBytes,(jsonStart,jsonSize)=>withBytes(data,(binStart,binSize)=>
    receive(1024,(out,n)=>engine.humanoit_rig_write_glb(jsonStart,jsonSize,binStart,binSize,out,n),
      wire=>wire.slice(),()=>Error('Invalid binary glTF output.'))))
}
export function compactGlb(bytes,{orderTextures=false,posed=false}={}){
  const input=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
  return withBytes(input,(start,size)=>receive(Math.max(size,1024),
    (out,n)=>engine.humanoit_rig_compact_glb(start,size,Number(Boolean(orderTextures))|(Number(Boolean(posed))<<1),out,n),
    wire=>wire.slice(),()=>Error('Invalid binary glTF output.')))
}
