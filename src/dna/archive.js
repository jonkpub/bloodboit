import {readRuntime} from '../epic/package-reader.js'
import {engine,withHeap} from '../blood.js'
// Local, topology-only template. Load on demand so the body editor can
// start without touching the DNA assembly tables.
let ready

const decoder=new TextDecoder('utf-8',{fatal:true})
function byteView(value){
  if(value instanceof Uint8Array)return value
  if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength)
  if(value instanceof ArrayBuffer)return new Uint8Array(value)
  if(value==null)throw TypeError('Missing byte input')
  return Uint8Array.from(value)
}
function unpackCall(input,capacity){
  const fn=engine.humanoit_dna_unpack_assembly
  for(let pass=0;pass<2;pass++){
    let required=0,result=null
    const inSize=Math.max(16,Math.ceil(input.length/16)*16)
    const outSize=Math.max(16,Math.ceil(capacity/16)*16)
    withHeap(inSize+outSize,start=>{
      if(input.length)new Uint8Array(engine.memory.buffer,start,input.length).set(input)
      required=fn(start,input.length,start+inSize,capacity)
      if(required>0&&required<=capacity)
        result=new Uint8Array(engine.memory.buffer,start+inSize,required).slice()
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
const types={u1:Uint8Array,u2:Uint16Array,f4:Float32Array,i4:Int32Array}
function readSlice(binary,slice,kind){
  const Type=types[kind]
  if(!Type)throw Error('Invalid engine response.')
  const start=Number(slice.offset),count=Number(slice.length)
  const byteLength=count*Type.BYTES_PER_ELEMENT
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(count)||start<0||count<0||start+byteLength>binary.length)
    throw Error('Invalid engine response.')
  return new Type(binary.slice(start,start+byteLength).buffer,0,count)
}
export function unpackAssembly(input){
  const view=byteView(input)
  const bytes=unpackCall(view,Math.max(4096,view.length*4))
  const {meta,binary}=decodeEnvelope(bytes)
  const slices=new Map(meta.data.map(entry=>[entry.name,entry]))
  const arrays={}
  for(const entry of meta.arrays)
    arrays[entry.name]=[entry.kind,entry.start,entry.length]
  const table={
    version:meta.version,
    counts:meta.counts,
    limits:meta.limits,
    parts:Object.fromEntries(meta.parts.map(part=>[part.key,part.value])),
    jointRules:meta.jointRules.map(lod=>lod.map(joint=>joint.map(target=>[target.joint,target.ratio]))),
    arrays,
  }
  for(const [name,spec]of Object.entries(arrays)){
    const slice=slices.get(name)
    if(!slice)throw Error('Invalid engine response.')
    table[name]=readSlice(binary,slice,spec[0])
  }
  table.faces=meta.faces.map(slice=>readSlice(binary,slice,'i4'))
  return table
}
export async function assembly(){
  if(!ready)ready=readRuntime('dna/assembly-v1.bin').then(unpackAssembly).catch(error=>{ready=null;throw error})
  return ready
}
