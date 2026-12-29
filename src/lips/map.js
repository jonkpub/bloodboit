// Version 1 stores two neutral-space lip strips in RGBA8. R is height, G
// pigment variation, B roughness and A wetness. No photograph or URL.
// The encoding, decoding and validation live in humanoit.lips (Blood).
import {engine,invoke,output,withHeap,receive} from '../blood.js'

const dimensions=new Uint32Array(2)
invoke(engine.humanoit_lips_map_dims,output(Uint32Array,dimensions))
export const lipMapWidth=dimensions[0],lipMapHeight=dimensions[1]
const size=lipMapWidth*lipMapHeight*4
const encodedLength=4*Math.ceil(size/3)
const prefix=source=>'lip1:'+source+':'
const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})
const EMPTY=new Uint8Array(0)
const messages={
  [-1]:'Invalid lip map source',
  [-2]:'Invalid lip map size',
  [-3]:'Invalid lip map',
  [-4]:'Invalid lip map encoding',
  [-5]:'Invalid lip material value',
  [-6]:'Invalid lower lip color'
}
const mapError=code=>Error(messages[code]??'Invalid lip map')

function withTyped(array,run){
  const bytes=array.length*array.BYTES_PER_ELEMENT
  return withHeap(bytes,start=>{
    if(bytes)new Uint8Array(engine.memory.buffer,start,bytes)
      .set(new Uint8Array(array.buffer,array.byteOffset,bytes))
    return run(start,array.length)
  })
}

export function packLipMap(bytes,source){
  if(source!=='photo'&&source!=='generated')throw Error('Invalid lip map source')
  if(!(bytes instanceof Uint8Array)||bytes.length!==size)throw Error('Invalid lip map size')
  const capacity=prefix(source).length+encodedLength
  const sourceBytes=encoder.encode(source)
  return withTyped(bytes,(bp,bl)=>withTyped(sourceBytes,(sp,sl)=>
    receive(capacity,(out,cap)=>engine.humanoit_lips_pack_lip_map(bp,bl,sp,sl,out,cap),
      data=>decoder.decode(data),code=>mapError(code))))
}

export function unpackLipMap(value){
  const source=typeof value==='string'&&['photo','generated'].find(s=>value.startsWith(prefix(s)))
  if(!source||value.length!==prefix(source).length+encodedLength)throw Error('Invalid lip map')
  if(/[^\x00-\x7f]/.test(value))throw Error('Invalid lip map encoding')
  const encoded=encoder.encode(value)
  return withTyped(encoded,(vp,vl)=>withHeap(size+16,start=>{
    const status=engine.humanoit_lips_unpack_lip_map(vp,vl,start,size,start+size,16)
    if(status<0)throw mapError(status)
    const bytes=new Uint8Array(size)
    bytes.set(new Uint8Array(engine.memory.buffer,start,size))
    const sourceName=decoder.decode(new Uint8Array(engine.memory.buffer,start+size,status))
    return {bytes,source:sourceName}
  }))
}

const checked=['lipMapStrength','lipLowerMix','lipScattering','lipDefinition','lipWetness']
export function validateLipLook(look){
  const map=look.lipMap
  const color=look.lipLowerColor
  if(typeof map==='string'&&/[^\x00-\x7f]/.test(map))unpackLipMap(map)
  let flags=0
  if(map!=null){
    if(typeof map==='string')flags|=1
    else flags|=2
  }
  const numbers=new Float64Array(5)
  for(let i=0;i<5;i++){
    const n=look[checked[i]]
    if(n!==undefined){flags|=1<<(2+i);numbers[i]=typeof n==='number'?n:NaN}
  }
  if(color!==undefined){
    if(typeof color==='string')flags|=1<<7
    else flags|=1<<8
  }
  const mapBytes=typeof map==='string'?encoder.encode(map):EMPTY
  const colorBytes=typeof color==='string'?encoder.encode(color):EMPTY
  const status=withTyped(mapBytes,(mp,ml)=>withTyped(colorBytes,(cp,cl)=>
    withTyped(numbers,(np,nl)=>engine.humanoit_lips_validate_look(mp,ml,cp,cl,np,nl,flags))))
  if(status<0)throw mapError(status)
}
