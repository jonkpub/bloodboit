import {controlFrame} from '../character/body-tree.js'
import {engine,withHeap} from '../blood.js'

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
  return Uint8Array.from(value??[])
}
function asU32(values){return values instanceof Uint32Array?values:Uint32Array.from(values??[])}
function asU16(values){return values instanceof Uint16Array?values:Uint16Array.from(values??[])}
function asI32(values){return values instanceof Int32Array?values:Int32Array.from(values??[])}
function asF32(values){return values instanceof Float32Array?values:Float32Array.from(values??[])}
function asF64(values){return values instanceof Float64Array?values:Float64Array.from(values??[])}
function asBytes(values){return values instanceof Uint8Array?values:byteView(values??[])}
function packTyped(list,Type,convert){
  const arrays=list.map(value=>{
    const values=value??[]
    return values instanceof Type?values:Type.from(convert?convert(values):values)
  })
  const offsets=new Uint32Array(arrays.length+1)
  let count=0
  for(let i=0;i<arrays.length;i++){offsets[i]=count;count+=arrays[i].length}
  offsets[arrays.length]=count
  const values=new Type(count)
  let at=0
  for(const array of arrays){values.set(array,at);at+=array.length}
  return {values,offsets}
}
function packBytes(list){
  const arrays=list.map(value=>asBytes(value))
  const offsets=new Uint32Array(arrays.length+1)
  let count=0
  for(let i=0;i<arrays.length;i++){offsets[i]=count;count+=arrays[i].length}
  offsets[arrays.length]=count
  const values=new Uint8Array(count)
  let at=0
  for(const array of arrays){values.set(array,at);at+=array.length}
  return {values,offsets}
}
function input(type,values){return {type,data:values}}
function slice(binary,spec,Type){
  const offset=Number(spec.offset),length=Number(spec.length)
  const byteLength=length*Type.BYTES_PER_ELEMENT
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset+byteLength>binary.length)
    throw Error('Invalid engine response.')
  return new Type(binary.slice(offset,offset+byteLength).buffer,0,length)
}
function decodeSkin(meta,binary){
  return {
    offsets:slice(binary,meta.offsets,Uint32Array),
    jointIds:slice(binary,meta.jointIds,Uint16Array),
    weights:slice(binary,meta.weights,Float32Array),
  }
}
function packRuleList(rules){
  const list=rules??[]
  const offsets=new Uint32Array(list.length+1)
  const joints=[]
  const ratios=[]
  let count=0
  for(let i=0;i<list.length;i++){
    offsets[i]=count
    for(const target of list[i]??[]){joints.push(target[0]);ratios.push(target[1]);count++}
  }
  offsets[list.length]=count
  return {offsets,joints:Uint32Array.from(joints),ratios:Float64Array.from(ratios)}
}
function packRulesByLod(rules){
  const list=rules??[]
  const lodOffsets=[0]
  const jointOffsets=[0]
  const joints=[]
  const ratios=[]
  let jointCount=0
  for(const lod of list){
    const jointsList=lod??[]
    for(const targets of jointsList){
      for(const target of targets??[]){joints.push(target[0]);ratios.push(target[1])}
      jointOffsets.push(joints.length)
      jointCount++
    }
    lodOffsets.push(jointCount)
  }
  return {
    lodOffsets:Uint32Array.from(lodOffsets),
    jointOffsets:Uint32Array.from(jointOffsets),
    joints:Uint32Array.from(joints),
    ratios:Float64Array.from(ratios),
  }
}

// A lower-LOD point has a barycentric anchor and a displacement in the
// tangent / bitangent / normal frame of that exact LOD-0 driver triangle.
export function transfer(archive,lod,p){
  return transferFrames(archive['ids'+lod],archive['w'+lod],archive['delta'+lod],p)
}
export function transferFrames(ids,w,offset,p,out=new Float32Array(ids.length)){
  const {binary}=callEnvelope('humanoit_dna_transfer_frames',[
    input(Uint32Array,asU32(ids)),
    input(Float64Array,asF64(w)),
    input(Float64Array,asF64(offset)),
    input(Float64Array,asF64(p)),
  ],Math.max(4096,ids.length*8+16))
  const copy=binary.slice()
  if(copy.length%8)throw Error('Invalid engine response.')
  const values=new Float64Array(copy.buffer,0,copy.length/8)
  if((out instanceof Float32Array||out instanceof Float64Array)&&out.length>=values.length)out.set(values)
  else for(let i=0;i<values.length;i++)out[i]=values[i]
  return out
}

// Accumulate polygon area normals before selecting headless body indices.
// Paired seam normals then agree in the separate and combined files.
export function polygonNormals(p,faces){
  const source=asF64(p)
  const {binary}=callEnvelope('humanoit_dna_polygon_normals',[
    input(Float64Array,source),
    input(Int32Array,asI32(faces)),
  ],Math.max(4096,source.length*4+1024))
  const copy=binary.slice()
  if(copy.length%4)throw Error('Invalid engine response.')
  return new Float32Array(copy.buffer,0,copy.length/4)
}

export function checkSkin(skin,n){
  const {offsets,jointIds,weights}=skin??{}
  if(!Number.isInteger(n)||n<0||n>0xffffffff)
    throw Error('Body DNA · Expected the complete welded body skin.')
  callEnvelope('humanoit_dna_check_skin',[
    input(Uint32Array,asU32(offsets)),
    input(Uint16Array,asU16(jointIds)),
    input(Float64Array,asF64(weights)),
    n,
  ],256)
}

export function reduceSkin(archive,lod,skin,parents){
  const ids=asU32(archive['ids'+lod])
  const w=asF32(archive['w'+lod])
  const offsetLists=packRuleList(archive.jointRules?.[lod-1])
  const seam=asU32(archive['seam'+lod])
  const limit=archive.limits[lod]
  const source=skin??{}
  const {meta,binary}=callEnvelope('humanoit_dna_reduce_skin',[
    input(Uint32Array,ids),
    input(Float32Array,w),
    input(Uint32Array,seam),
    limit,
    input(Uint32Array,offsetLists.offsets),
    input(Uint32Array,offsetLists.joints),
    input(Float64Array,offsetLists.ratios),
    input(Uint32Array,asU32(source.offsets)),
    input(Uint16Array,asU16(source.jointIds)),
    input(Float32Array,asF32(source.weights)),
    input(Int32Array,asI32(parents)),
  ],Math.max(4096,(source.weights?.length??0)*6+1024))
  const decoded=decodeSkin(meta,binary)
  return {offsets:decoded.offsets,weights:decoded.weights,jointIds:decoded.jointIds}
}

function writeSkinInput(skin){
  const source=skin??{}
  return [
    input(Uint32Array,asU32(source.offsets)),
    input(Uint16Array,asU16(source.jointIds)),
    input(Float32Array,asF32(source.weights)),
  ]
}
export function writeGeometry(b,m,archive,variant){
  const parents=Int32Array.from(b.parents.map((_,i)=>controlFrame(b,i)))
  const rest=asF64(m?.restPositions??[])
  const skin=writeSkinInput(m?.skin)
  const counts=asU32(archive.counts)
  const limits=asU32(archive.limits)
  const faces=packTyped(archive.faces??[],Int32Array)
  const combinedUV=packBytes([0,1,2,3].map(lod=>archive['combined'+lod+'UV']??[]))
  const bodyUV=packBytes([0,1,2,3].map(lod=>archive['body'+lod+'UV']??[]))
  const combinedTopology=packBytes([0,1,2,3].map(lod=>archive['combined'+lod+'Topology']??[]))
  const bodyTopology=packBytes([0,1,2,3].map(lod=>archive['body'+lod+'Topology']??[]))
  const bodyIndex=packTyped([0,1,2,3].map(lod=>archive['bodyIndex'+lod]??[]),Uint32Array)
  const ids=packTyped([0,1,2,3].map(lod=>archive['ids'+lod]??[]),Uint32Array)
  const w=packTyped([0,1,2,3].map(lod=>archive['w'+lod]??[]),Float32Array)
  const delta=packTyped([0,1,2,3].map(lod=>archive['delta'+lod]??[]),Float32Array)
  const seams=packTyped([0,1,2,3].map(lod=>archive['seam'+lod]??[]),Uint32Array)
  const rules=packRulesByLod(archive.jointRules)
  const {binary}=callEnvelope('humanoit_dna_write_geometry',[
    input(Int32Array,parents),
    input(Float64Array,rest),
    ...skin,
    input(Uint32Array,counts),
    input(Uint32Array,limits),
    input(Int32Array,faces.values),
    input(Uint32Array,faces.offsets),
    input(Uint8Array,combinedUV.values),
    input(Uint32Array,combinedUV.offsets),
    input(Uint8Array,bodyUV.values),
    input(Uint32Array,bodyUV.offsets),
    input(Uint8Array,combinedTopology.values),
    input(Uint32Array,combinedTopology.offsets),
    input(Uint8Array,bodyTopology.values),
    input(Uint32Array,bodyTopology.offsets),
    input(Uint32Array,bodyIndex.values),
    input(Uint32Array,bodyIndex.offsets),
    input(Uint32Array,ids.values),
    input(Uint32Array,ids.offsets),
    input(Float32Array,w.values),
    input(Uint32Array,w.offsets),
    input(Float32Array,delta.values),
    input(Uint32Array,delta.offsets),
    input(Uint32Array,seams.values),
    input(Uint32Array,seams.offsets),
    input(Uint32Array,rules.lodOffsets),
    input(Uint32Array,rules.jointOffsets),
    input(Uint32Array,rules.joints),
    input(Float64Array,rules.ratios),
    Number(variant==='body'),
  ],variant==='combined'?8000000:5000000)
  return binary.slice()
}

export function readGeometry(data,archive,variant,fixed){
  const source=byteView(data)
  const bodyCounts=[0,1,2,3].map(lod=>archive['bodyIndex'+lod]?.length??0)
  const combinedUV=packBytes([0,1,2,3].map(lod=>archive['combined'+lod+'UV']??[]))
  const bodyUV=packBytes([0,1,2,3].map(lod=>archive['body'+lod+'UV']??[]))
  const combinedTopology=packBytes([0,1,2,3].map(lod=>archive['combined'+lod+'Topology']??[]))
  const bodyTopology=packBytes([0,1,2,3].map(lod=>archive['body'+lod+'Topology']??[]))
  const {meta,binary}=callEnvelope('humanoit_dna_read_geometry',[
    input(Uint8Array,source),
    Number(variant==='body')|(fixed?2:0),
    input(Uint32Array,asU32(archive.counts)),
    input(Uint32Array,Uint32Array.from(bodyCounts)),
    input(Uint32Array,asU32(archive.limits)),
    input(Uint8Array,combinedUV.values),
    input(Uint32Array,combinedUV.offsets),
    input(Uint8Array,bodyUV.values),
    input(Uint32Array,bodyUV.offsets),
    input(Uint8Array,combinedTopology.values),
    input(Uint32Array,combinedTopology.offsets),
    input(Uint8Array,bodyTopology.values),
    input(Uint32Array,bodyTopology.offsets),
  ],Math.max(4096,source.length*2+4096))
  return meta.meshes.map(mesh=>({
    positions:slice(binary,mesh.positions,Float32Array),
    normals:slice(binary,mesh.normals,Float32Array),
    skin:{
      offsets:slice(binary,mesh.skin.offsets,Uint32Array),
      jointIds:slice(binary,mesh.skin.jointIds,Uint16Array),
      weights:slice(binary,mesh.skin.weights,Float32Array),
    },
  }))
}
