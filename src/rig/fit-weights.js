// The editor samples the Three.js skeleton. Blood fits each batch to the
// original surface motion. Yield between batches for progress and cancel.
import {engine,input,output,inOut,invoke} from '../blood.js'
import {HEAD} from '../head/archive.js'
import {boneParents,skinInputs} from './weight-rows.js'

const block=4096
export const fingerJoint=name=>/^(thumb|index|middle|ring|pinky)_/.test(name)

function fitted(count,fn,args,accept){
  const lengths=new Uint32Array(count+1),ids=new Uint32Array(count*4),weights=new Float64Array(count*4)
  invoke(fn,...args,output(Uint32Array,lengths),output(Uint32Array,ids),output(Float64Array,weights))
  let changed=0
  for(let i=0;i<count;i++){
    if(!lengths[i])continue
    const row=[]
    for(let j=4*i;j<4*i+lengths[i];j++)row.push([ids[j],weights[j]])
    accept(i,row)
    changed++
  }
  return {changed,omitted:lengths[count]}
}

function motionInputs(rig,m,basis){
  if(!rig)return [input(Int32Array,[]),input(Uint8Array,[]),input(Float64Array,[]),
    input(Float64Array,[]),input(Uint32Array,[]),input(Uint32Array,[]),input(Float64Array,[])]
  const width=12*rig.count
  if(width<=0||basis.length>512||width*basis.length>8_388_608)
    throw RangeError('Invalid motion sample dimensions.')
  const frames=new Float64Array(width*basis.length)
  for(let i=0;i<basis.length;i++){
    if(basis[i].length!==width)throw RangeError('Invalid body matrix palette.')
    frames.set(basis[i],i*width)
  }
  const fingers=Uint8Array.from(rig.bones.slice(0,rig.count),bone=>+fingerJoint(bone.name))
  return [input(Int32Array,boneParents(rig.bones)),input(Uint8Array,fingers),input(Float64Array,frames),
    input(Float64Array,m.positions),...skinInputs(m.skin)]
}

export function motionMetric(rig,m,basis){
  const fields=motionInputs(rig,m,basis),rows=rig.bodyRows
  function evaluate(idx,row,n,matrix,factor,mix){
    if(!Number.isInteger(idx)||idx<0||idx>=m.skin.offsets.length-1||!Number.isInteger(n)||n<0||n>24)
      throw RangeError('Invalid motion row.')
    const status=new Uint32Array(mix?513:1)
    invoke(engine.humanoit_rig_motion_row,idx,n,factor,+mix,input(Uint32Array,row.map(p=>p[0])),
      input(Float64Array,row.map(p=>p[1])),...fields,inOut(Float64Array,matrix),output(Uint32Array,status))
    return status
  }
  function add(idx,row,n,matrix,factor=1){
    return !!evaluate(idx,row,n,matrix,factor,false)[0]
  }
  function mix(idx,full){
    const extra=evaluate(idx,full,0,[],0,true)
    if(!extra[0])return full
    return full.concat(Array.from(extra.subarray(1,1+extra[0]),joint=>[joint,0]))
  }
  async function body(progress){
    const count=m.skin.offsets.length-1
    let changed=0
    for(let start=HEAD;start<count;){
      if(progress&&start%block===0)await progress((start-HEAD)/(count-HEAD))
      const end=Math.min(start+block-start%block,count)
      changed+=fitted(end-start,engine.humanoit_rig_fit_body,[start,end,...fields],
        (i,row)=>{rows[start+i]=row}).changed
      start=end
    }
    return changed
  }
  return {body,mix,add,rows,fields}
}

export async function reduceSamples(rig,positions,target,palette,count,{progress,metric,fit,lambda}){
  const vertices=positions.length/3
  if(!Number.isInteger(count)||count<=0||count>512||!Number.isInteger(vertices)||target.length!==positions.length*count)
    throw RangeError('Inconsistent expression samples.')
  const fields=metric?metric.fields:motionInputs()
  const shared=[input(Float32Array,palette),...skinInputs(rig.weightRows),...fields]
  let changed=0,omitted=0
  for(let start=0;start<vertices;start+=block){
    if(progress)await progress(.4+.6*start/vertices)
    const end=Math.min(start+block,vertices)
    // Keep the original row objects: material and mesh assembly can already
    // hold references to them. Access populates the full-row cache as well.
    for(let i=start;i<end;i++)rig.influences(i)
    const result=fitted(end-start,engine.humanoit_rig_fit_face,[start,rig.count,count,lambda,fit,
      input(Float32Array,positions.subarray(3*start,3*end)),
      input(Float32Array,target.subarray(3*count*start,3*count*end)),...shared],(i,row)=>{
        const top=rig.influences(start+i)
        top.splice(0,top.length,...row)
      })
    changed+=result.changed
    omitted+=result.omitted
  }
  return {changed,omitted}
}
