// DNA generation 2, version 5. All lengths, offsets, indices and floats
// in a DNA file are big endian. Never trust an imported vector's length.
import {engine,withHeap} from '../blood.js'

export const FILE_LIMIT=32*1024*1024
export function requireDNA(ok,message){
  if(!ok)throw new Error('Body DNA · '+message)
}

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

function callBool(name,fields){
  const fn=engine[name]
  if(typeof fn!=='function')throw Error('Missing engine binding · '+name)
  let result=false,size=0
  const offsets=[]
  for(const field of fields){
    const count=field.count??field.data.length
    offsets.push(size)
    size+=Math.max(16,Math.ceil(count*field.type.BYTES_PER_ELEMENT/16)*16)
  }
  withHeap(size,start=>{
    const args=[]
    for(let i=0;i<fields.length;i++){
      const field=fields[i],count=field.count??field.data.length
      if(field.data)new field.type(engine.memory.buffer,start+offsets[i],count).set(field.data)
      args.push(start+offsets[i],count)
    }
    result=!!fn(...args)
  })
  return result
}
export function equalBytes(a,b){
  const left=byteViewCompat(a),right=byteViewCompat(b)
  return callBool('humanoit_dna_equal_bytes',[
    {type:Uint8Array,data:left},{type:Uint8Array,data:right},
  ])
}
function byteViewCompat(value){
  if(value instanceof Uint8Array)return value
  if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength)
  if(value instanceof ArrayBuffer)return new Uint8Array(value)
  return Uint8Array.from(value)
}
export async function fileBytes(input){
  if(typeof input?.arrayBuffer==='function'){
    requireDNA(input.size>0&&input.size<=FILE_LIMIT,'Choose a body DNA file under 32 MB.')
    input=await input.arrayBuffer()
  }
  const bytes=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):
    input instanceof ArrayBuffer?new Uint8Array(input):null
  requireDNA(bytes&&bytes.byteLength>0&&bytes.byteLength<=FILE_LIMIT,'Choose a body DNA file under 32 MB.')
  return bytes
}

export class Reader{
  constructor(bytes){
    this.bytes=bytes
    this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    this.p=0
  }
  take(size){
    const end=this.p+size
    requireDNA(end<=this.bytes.length,'Truncated or damaged file.')
    const begin=this.p
    this.p=end
    return this.bytes.subarray(begin,end)
  }
  u16(){
    const p=this.p
    this.p+=2
    if(this.p>this.bytes.length)throw new Error('Body DNA · Missing 16-bit value.')
    return this.view.getUint16(p)
  }
  u32(){
    const p=this.p
    this.p+=4
    if(this.p>this.bytes.length)throw new Error('Body DNA · Missing 32-bit value.')
    return this.view.getUint32(p)
  }
  float(limit=1e4){
    const p=this.p
    this.p+=4
    if(this.p>this.bytes.length)throw new Error('Body DNA · Missing float.')
    const value=this.view.getFloat32(p)
    requireDNA(Math.abs(value)<=limit,'Invalid coordinate, weight or rotation.')
    return value
  }
  text(max=1024){
    const size=this.u32()
    requireDNA(size<=max,'Text entry exceeds the safety limit.')
    return decoder.decode(this.take(size))
  }
  expect(n,what='vector'){
    requireDNA(this.u32()===n,'Wrong '+what+' count.')
  }
  xyz(n,limit=1e4){
    const data=new Float32Array(n*3)
    for(let j=0;j<3;j++){
      this.expect(n,'XYZ coordinate')
      for(let i=j;i<data.length;i+=3)data[i]=this.float(limit)
    }
    return data
  }
  done(){
    requireDNA(this.p===this.bytes.length,'Unexpected bytes at end of layer.')
  }
}

export class Writer{
  constructor(size=1024){
    this.bytes=new Uint8Array(size)
    this.view=new DataView(this.bytes.buffer)
    this.p=0
  }
  grow(n){
    if(n+this.p<=this.bytes.length)return
    requireDNA(n+this.p<=FILE_LIMIT,'Result too large.')
    const next=new Uint8Array(Math.max(this.bytes.length*2,this.p+n))
    next.set(this.bytes)
    this.bytes=next
    this.view=new DataView(next.buffer)
  }
  raw(b){this.grow(b.length);this.bytes.set(b,this.p);this.p+=b.length}
  u16(n){this.grow(2);this.view.setUint16(this.p,n);this.p+=2}
  u32(n){this.grow(4);this.view.setUint32(this.p,n);this.p+=4}
  float(v){this.grow(4);this.view.setFloat32(this.p,v);this.p+=4}
  text(t){const x=encoder.encode(t);this.u32(x.length);this.raw(x)}
  xyz(v,ids){
    const n=ids?ids.length:v.length/3
    this.grow(12*n+12)
    for(let c=0;c<3;c++){
      this.u32(n)
      for(let i=0;i<n;i++)this.float(v[(ids?ids[i]:i)*3+c])
    }
  }
  result(){return this.bytes.subarray(0,this.p)}
}

export function directory(bytes){
  const view=byteView(bytes)
  const {meta}=callEnvelope('humanoit_dna_directory',[{type:Uint8Array,data:view}],4096)
  const layers=new Map()
  for(const layer of meta.layers){
    if(layer.offset+layer.size>view.length)throw new Error('Body DNA · Invalid section offset.')
    layers.set(layer.key,{key:layer.key,revision:layer.revision,payload:view.subarray(layer.offset,layer.offset+layer.size)})
  }
  return {version:meta.version,layers}
}
export function assemble(parts,values){
  const keys=Object.keys(parts)
  const keyPacked=encodeStrings(keys)
  const revisions=Uint32Array.from(keys,key=>parts[key])
  const payloads=packBytes(keys.map(key=>values[key]))
  const {binary}=callEnvelope('humanoit_dna_assemble',[
    {type:Uint8Array,data:keyPacked.bytes},inputU32(keyPacked.offsets),
    {type:Uint32Array,data:revisions},
    {type:Uint8Array,data:payloads.bytes},inputU32(payloads.offsets),
  ],Math.max(4096,payloads.bytes.length+keyPacked.bytes.length+64))
  return binary.slice()
}
function inputU32(values){return {type:Uint32Array,data:values}}

export function descriptor(data,expectedLods=4){
  const view=byteView(data)
  const {meta}=callEnvelope('humanoit_dna_descriptor',[
    {type:Uint8Array,data:view},expectedLods,
  ],Math.max(4096,metaCapacity(view.length)))
  const metaFields=new Map(meta.meta.map(entry=>[entry.key,entry.value]))
  const identity=view.subarray(meta.identityOffset,meta.identityOffset+meta.identityLength)
  const settings=view.subarray(meta.settingsOffset)
  return {
    name:meta.name,identity,meta:metaFields,
    units:[meta.unit0,meta.unit1],axes:[meta.axis0,meta.axis1,meta.axis2],
    lods:meta.lods,complexity:meta.complexity,database:meta.database,settings,
  }
}
function metaCapacity(length){return Math.min(64*1024*1024,length*2+4096)}
export function writeDescriptor(source,name,metadata,expectedLods=4){
  const view=byteView(source)
  const entries=[...metadata]
  const keyPacked=encodeStrings(entries.map(entry=>entry[0]))
  const valuePacked=encodeStrings(entries.map(entry=>entry[1]))
  const nameBytes=encoder.encode(name)
  let estimate=view.length+1024
  for(const [key,value]of entries)estimate+=(key.length+value.length)*3
  const {binary}=callEnvelope('humanoit_dna_write_descriptor',[
    {type:Uint8Array,data:view},
    {type:Uint8Array,data:nameBytes},
    {type:Uint8Array,data:keyPacked.bytes},inputU32(keyPacked.offsets),
    {type:Uint8Array,data:valuePacked.bytes},inputU32(valuePacked.offsets),
    expectedLods,
  ],Math.max(4096,estimate))
  return binary.slice()
}
