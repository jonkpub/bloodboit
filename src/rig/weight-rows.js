// Sparse rows stay in typed arrays until an exporter needs editable pairs.
// Every rig owns its arrays, including when several clips share one worker.
import {engine,input,output,invoke} from '../blood.js'
import {HEAD,LIDS,LASH} from '../head/archive.js'

const size=LIDS+LASH

export function skinInputs({offsets,jointIds,weights}){
  return [input(Uint32Array,offsets),input(Uint32Array,jointIds),input(Float64Array,weights)]
}

function allocate(count,capacity){
  if(!Number.isSafeInteger(capacity)||capacity<0||capacity>16_777_216||count>4_194_304)throw RangeError('Skin layout exceeds the vertex or influence limit.')
  const offsets=new Uint32Array(count+1),jointIds=new Uint32Array(capacity),weights=new Float64Array(capacity)
  const fields=[output(Uint32Array,offsets),output(Uint32Array,jointIds),output(Float64Array,weights)]
  function compact(){
    const used=offsets[count]
    return {offsets,jointIds:jointIds.slice(0,used),weights:weights.slice(0,used)}
  }
  return {fields,compact}
}

export function pairs({offsets,jointIds,weights},id){
  const a=offsets[id],b=offsets[id+1]
  if(!(a<b))throw Error('Invalid multi-weight vertex.')
  const row=new Array(b-a)
  for(let i=a;i<b;i++)row[i-a]=[jointIds[i],weights[i]]
  return row
}

export function joinedWeights(count,head,map,face,body){
  const {skinIds=[],skinWeights=[]}=face
  const out=allocate(size,skinIds.length+body.offsets[HEAD]+size)
  const four=new Float64Array(4*size)
  invoke(engine.humanoit_rig_join_weights,count,head,input(Int32Array,map),input(Float64Array,face.mask),
    input(Uint32Array,face.skinOffsets),input(Uint32Array,skinIds),input(Float64Array,skinWeights),
    ...skinInputs(body),...out.fields,output(Float64Array,four))
  const rows=out.compact(),full=new Array(size),cache=new Array(size)
  let trimmed=0
  function influences(id){
    if(cache[id])return cache[id]
    const row=full[id]=pairs(rows,id)
    if(row.length>4)trimmed++
    return cache[id]=row.slice(0,4).map(([k],j)=>[k,four[4*id+j]])
  }
  return {rows,full,influences,get trimmed(){return trimmed}}
}

export function boneParents(bones){
  const index=new Map(bones.map((bone,i)=>[bone,i]))
  return Int32Array.from(bones,bone=>index.get(bone.parent)??-1)
}

export function multiWeights(rig,body){
  const parents=boneParents(rig.bones)
  const all=rig.weightRows
  const out=allocate(body.offsets.length-1+size,all.jointIds.length+body.jointIds.length+body.offsets[HEAD])
  invoke(engine.humanoit_rig_multi_weights,rig.count,input(Int32Array,parents),
    ...skinInputs(all),...skinInputs(body),...out.fields)
  return out.compact()
}
