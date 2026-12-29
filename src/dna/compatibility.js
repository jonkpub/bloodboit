// The 18 older compatibility rigs share the same neutral vertex
// order and bone hierarchy but can have other LOD membership and RBF rules.
// Identify *all* non-descriptor layers before relaxing the normal checks.
import {engine,withHeap} from '../blood.js'

const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})
function invokeEnvelope(name,fields,capacity=1024){
  const fn=engine[name]
  if(typeof fn!=='function')throw Error('Missing engine binding · '+name)
  for(let pass=0;pass<2;pass++){
    let required=0,result=null,size=0
    const offsets=[]
    for(const field of fields){
      if(typeof field==='number'){offsets.push(0);continue}
      const count=field.count??field.data?.length??0
      offsets.push(size)
      size+=Math.max(16,Math.ceil(count*field.type.BYTES_PER_ELEMENT/16)*16)
    }
    const outOffset=size
    const outSize=Math.max(16,Math.ceil(capacity/16)*16)
    size+=outSize
    withHeap(size,start=>{
      const args=[]
      for(let i=0;i<fields.length;i++){
        const field=fields[i]
        if(typeof field==='number'){args.push(field);continue}
        const count=field.count??field.data.length
        if(field.data)new field.type(engine.memory.buffer,start+offsets[i],count).set(field.data)
        args.push(start+offsets[i],count)
      }
      args.push(start+outOffset,capacity)
      required=fn(...args)
      if(required>0&&required<=capacity)
        result=new Uint8Array(engine.memory.buffer,start+outOffset,required).slice()
    })
    if(!(required>0))throw Error('Invalid engine response.')
    if(result)return result
    if(pass===1)throw Error('Engine returned inconsistent buffer sizes.')
    capacity=required
  }
}
function decodeEnvelope(bytes){
  if(!bytes.length||bytes[0]!==0&&bytes[0]!==1)throw Error('Invalid engine response.')
  if(bytes[0]===1)throw Error(decoder.decode(bytes.subarray(1)))
  if(bytes.length<5)throw Error('Invalid engine response.')
  const length=new DataView(bytes.buffer,bytes.byteOffset+1,4).getUint32(0,true)
  if(5+length>bytes.length)throw Error('Invalid engine response.')
  let meta
  try{meta=JSON.parse(decoder.decode(bytes.subarray(5,5+length)))}catch{throw Error('Invalid engine response.')}
  return {meta,binary:bytes.subarray(5+length)}
}
function callEnvelope(name,fields,capacity=1024){
  return decodeEnvelope(invokeEnvelope(name,fields,capacity))
}
function byteView(value){
  if(value instanceof Uint8Array)return value
  if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength)
  if(value instanceof ArrayBuffer)return new Uint8Array(value)
  if(value==null)throw TypeError('Missing byte input')
  return Uint8Array.from(value)
}
function asU32(values){return values instanceof Uint32Array?values:Uint32Array.from(values??[])}
function asU16(values){return values instanceof Uint16Array?values:Uint16Array.from(values??[])}
function asF32(values){return values instanceof Float32Array?values:Float32Array.from(values??[])}
function encodeStrings(list){
  const parts=list.map(value=>encoder.encode(value))
  const offsets=new Uint32Array(parts.length+1)
  let size=0
  for(let i=0;i<parts.length;i++){offsets[i]=size;size+=parts[i].length}
  offsets[parts.length]=size
  const bytes=new Uint8Array(size)
  let at=0
  for(const part of parts){bytes.set(part,at);at+=part.length}
  return {bytes,offsets}
}
function packBytes(list){
  const arrays=list.map(value=>byteView(value))
  const offsets=new Uint32Array(arrays.length+1)
  let size=0
  for(let i=0;i<arrays.length;i++){offsets[i]=size;size+=arrays[i].length}
  offsets[arrays.length]=size
  const bytes=new Uint8Array(size)
  let at=0
  for(const part of arrays){bytes.set(part,at);at+=part.length}
  return {bytes,offsets}
}
function slice(binary,spec,Type){
  const offset=Number(spec.offset),length=Number(spec.length)
  const byteLength=length*Type.BYTES_PER_ELEMENT
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset+byteLength>binary.length)
    throw Error('Invalid engine response.')
  return new Type(binary.slice(offset,offset+byteLength).buffer,0,length)
}
function input(type,values){return {type,data:values}}

export async function fixedIdentity(layers,table){
  if(!globalThis.crypto?.subtle)return null
  const keys=[...layers.keys()]
  const layerKeys=encodeStrings(keys)
  const layerRevisions=Uint32Array.from(keys,key=>layers.get(key).revision)
  const layerPayloads=packBytes(keys.map(key=>layers.get(key).payload))
  const parts=table.parts
  const partKeys=Object.keys(parts)
  const partNames=encodeStrings(partKeys)
  const partRevisions=Uint32Array.from(partKeys,key=>parts[key])
  const {meta}=callEnvelope('humanoit_dna_fixed_identity',[
    input(Uint8Array,layerKeys.bytes),input(Uint32Array,layerKeys.offsets),
    input(Uint32Array,layerRevisions),
    input(Uint8Array,layerPayloads.bytes),input(Uint32Array,layerPayloads.offsets),
    input(Uint8Array,partNames.bytes),input(Uint32Array,partNames.offsets),
    input(Uint32Array,partRevisions),
  ],512)
  return meta.result??null
}

// Fixed templates sometimes include complex legacy rows with many zero
// entries. The viewport keeps every original entry. When editing a shape,
// adapt to the current 12/8/8/4 influence limits for newly written files.
export function modernSkin(source,count){
  const inputSkin=source??{}
  const {meta,binary}=callEnvelope('humanoit_dna_modern_skin',[
    input(Uint32Array,asU32(inputSkin.offsets)),
    input(Uint16Array,asU16(inputSkin.jointIds)),
    input(Float32Array,asF32(inputSkin.weights)),
    count,
  ],Math.max(4096,(inputSkin.weights?.length??0)*6+4096))
  return {
    weights:slice(binary,meta.weights,Float32Array),
    jointIds:slice(binary,meta.jointIds,Uint16Array),
    offsets:slice(binary,meta.offsets,Uint32Array),
  }
}
