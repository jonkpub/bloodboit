import {normals} from '../math/mesh.js'
import {engine,input,output,inOut,invoke} from '../blood.js'
import {handLayout,handPatch,handSamples} from './hand-landmarks.js'
import {localNormals} from './local-normals.js'

const patches=new WeakMap()
export const handFields=handLayout.fields
const names=handFields.map(f=>f.id)
const floats=data=>input(Float64Array,data)
const packed=data=>inOut(Float32Array,data)
const empty=new Float64Array()

function values(d){
  if(!d||typeof d!=='object'||Array.isArray(d))return empty
  return Float64Array.from(names,key=>Number.isFinite(d[key])?d[key]:NaN)
}
export function checkedHandDetail(input){
  const left=values(input?.left),right=values(input?.right)
  const out=new Float64Array(left.length+right.length)
  const result={}
  if(!out.length)return result
  invoke(engine.humanoit_hand_detail_values,floats(left),floats(right),output(Float64Array,out))
  const unpack=start=>Object.fromEntries(names.map((key,i)=>[key,out[start+i]]))
  if(left.length)result.left=unpack(0)
  if(right.length)result.right=unpack(left.length)
  return result
}
export const sourceHandDetail=checkedHandDetail({left:{},right:{}})

export function raisedFingernails(digits,side){
  return !!(digits?.[side]?.fingerPlates??digits?.fingerPlates)
}

function gather(ids,data,buffer,size){
  let k=0
  for(const i of ids){
    const start=i*size
    if(start+size>data.length)throw RangeError('Missing hand vertex.')
    for(let j=0;j<size;j++)buffer[k++]=data[start+j]
  }
  return buffer
}

function scatter(ids,data,buffer,size){
  let k=0
  for(const i of ids){
    const start=i*size
    for(let j=0;j<size;j++)data[start+j]=buffer[k++]
  }
}

function bindHand(body,side,detail,rest,fields,raised){
  const {ids,rows,web}=handPatch(body,side)
  const n=ids.length
  const p=new Float32Array(n*3),normal=new Float32Array(n*3)
  const attrs=fields.map(f=>gather(ids,f.array,new Float32Array(n*4),4))
  const lengths=new Uint32Array(4)
  const storage=[handLayout.state,n*handLayout.entries,n*handLayout.folds,n*handLayout.drivers]
    .map(size=>new Float64Array(size))
  const restData=data=>input(Float32Array,gather(ids,data,p,3))
  invoke(engine.humanoit_hand_detail_bind,
    floats(names.map(key=>detail[key])),floats(rows),floats(web),restData(rest),
    (side==='left'?1:0)|(raised?2:0),
    ...attrs.map(packed),...storage.map(row=>output(Float64Array,row)),output(Uint32Array,lengths))
  for(const [i,buffer] of attrs.entries())scatter(ids,fields[i].array,buffer,4)
  const [state,entries,folds,drivers]=storage.map((row,i)=>row.slice(0,lengths[i]))
  const binding=()=>[inOut(Float64Array,state),floats(entries),floats(folds),inOut(Float64Array,drivers)]
  const [field,,,relief]=attrs
  return {
    side,displaced:!!entries.length,
    rebind(positions){
      invoke(engine.humanoit_hand_detail_rebind,...binding(),restData(positions))
    },
    update(positions,source){
      if(!entries.length&&!folds.length)return false
      gather(ids,positions,p,3)
      if(entries.length)gather(ids,source,normal,3)
      gather(ids,fields[0].array,field,4)
      gather(ids,fields[3].array,relief,4)
      let changed
      invoke((...args)=>{
        changed=engine.humanoit_hand_detail_update(...args)
        return changed>=0
      },...binding(),packed(p),input(Float32Array,normal),packed(field),packed(relief))
      if(entries.length)scatter(ids,positions,p,3)
      if(changed)scatter(ids,fields[0].array,field,4)
      if(changed||entries.length)scatter(ids,fields[3].array,relief,4)
      return changed===1
    },
    dispose(){
      for(const i of ids)for(const f of fields)f.array.fill(0,4*i,4*i+4)
    }
  }
}

export function createHandDetail({body,mesh,rest=body.anchor,settings=sourceHandDetail,digits}){
  const attrs=mesh.geometry.attributes
  const fields=[attrs.footField,attrs.footVein,attrs.footStyle,attrs.footRelief]
  const hands=Object.entries(checkedHandDetail(settings)).map(([side,d])=>
    bindHand(body,side,d,rest,fields,raisedFingernails(digits,side)))
  const displaced=hands.some(h=>h.displaced)
  let scratch,patch
  for(const f of fields)f.needsUpdate=true
  return {
    displaced,
    rebind(positions=body.anchor){for(const hand of hands)hand.rebind(positions)},
    shade(positions,source,out){
      if(!patch){
        const cache=patches.get(body)??{}
        patches.set(body,cache)
        const active=hands.filter(h=>h.displaced)
        const key=active.length===2?'both':active[0]?.side??'none'
        patch=cache[key]??=localNormals(body.anchor.length/3,body.triangles,active.map(h=>handSamples(body,h.side)))
      }
      patch(positions,source,out)
    },
    update({positions,normal}){
      const n=normal??(displaced&&normals(positions,body.triangles,scratch??=new Float32Array(positions.length)))
      let changed=false
      for(const hand of hands)if(hand.update(positions,n))changed=true
      if(changed)attrs.footField.needsUpdate=true
      if(changed||displaced)attrs.footRelief.needsUpdate=true
    },
    dispose(){
      for(const hand of hands)hand.dispose()
      for(const f of fields)f.needsUpdate=true
    }
  }
}
