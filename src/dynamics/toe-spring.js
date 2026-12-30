// Blood owns the joint locks, spring integration and periodic sampling.
// The host keeps views of captured tracks and calls the editor's sampler.
import {engine,input,invoke,output,request} from '../blood.js'
import {digitSettings} from './digit-settings.js'

export const bendKeys=request('footloads.bend_keys')
export const springKeys=request('footloads.spring_keys')
const keys=[...springKeys,...bendKeys]
const encoder=new TextEncoder()
const json=value=>input(Uint8Array,encoder.encode(JSON.stringify(value)))
const settings=(digits,side)=>({digits:digitSettings(digits,keys),side})
const presetFor=p=>Number.isFinite(p?.adipose)?{adipose:p.adipose}:undefined

export function hasSpring(digits,side){
  return request('footloads.has_spring',{digits:digitSettings(digits,['toeSpring']),side})
}

export function toeBendLocks(digits,side){
  return request('footloads.toe_locks',settings(digits,side))
}

export function springProfile(digits,side,preset){
  const profile=request('footloads.spring_profile',{...settings(digits,side),preset:presetFor(preset)})
  if(!profile)return
  const {yield_m,...rest}=profile
  return {...rest,yieldM:yield_m}
}

export function supportedCurl(p,d,load,gap,arm,depth,extension,moving=false){
  const {yieldM,...profile}=p
  return request('footloads.supported_curl',{p:{...profile,yield_m:yieldM},
    d,load,gap,arm,depth,extension,moving})
}

export function loadToeSupport(meta,buffer){
  const invalid='Invalid Footsie toe support data'
  if(!(buffer instanceof ArrayBuffer))throw Error(invalid)
  const entry=value=>{
    if(!Array.isArray(value))throw Error(invalid)
    const [tag,offset,length]=value
    return {tag,offset,length}
  }
  const {version,fps,count,stride,length,left,right,preset}=meta??{}
  const spec={version,fps,count,stride,length,left:entry(left),right:entry(right),preset:presetFor(preset)}
  const layout=new Float64Array(5)
  try{
    invoke(engine.humanoit_support_layout,json(spec),input(Uint8Array,new Uint8Array(buffer)),
      output(Float64Array,layout))
  }catch(cause){
    throw Error(invalid,{cause})
  }
  const track=offset=>new Float32Array(buffer,offset,layout[3])
  return {count:layout[0],left:track(layout[1]),right:track(layout[2]),preset:{adipose:layout[4]}}
}

// Cache by the private contact table. A single ray edit can reuse all
// other trajectories, and changing takes releases the old cache.
const caches=new WeakMap()
function curve(track,samples,plan,ray){
  if(!caches.has(track))caches.set(track,new Map())
  const cache=caches.get(track)
  const {profile:p,frames,substeps}=plan
  const key=[ray.offset,frames,p.rest[ray.digit],p.k,p.damping,p.friction,p.yield_m].join('/')
  if(!cache.has(key)){
    const angles=new Float32Array(frames*substeps)
    invoke(engine.humanoit_spring_curve,json(p),ray.digit,input(Float32Array,samples),
      +(ray.offset==null),output(Float32Array,angles))
    if(cache.size>=24)cache.delete(cache.keys().next().value)
    cache.set(key,angles)
  }
  return cache.get(key)
}

function bindRay(plan,ray,track,sample,side){
  const {frames,fps,stride}=plan
  let samples
  if(ray.offset==null){
    samples=new Float32Array(3*frames)
    track=new Float32Array(stride*frames)
    for(let i=0;i<frames;i++){
      const values=sample(i/fps).feet[side]
      samples.set([values[88],values[89],values[ray.extension]],3*i)
      track[i*stride+1]=samples[3*i+1]
    }
  }else samples=track.subarray(ray.offset,ray.offset+stride*frames)
  return {...ray,track,angles:curve(track,samples,plan,ray)}
}

export function footsieSprings(sample,digits,support){
  const active=new Map()
  const phase=new Float64Array(6)
  for(const side of ['left','right']){
    const track=support?.[side]
    const plan=request('footloads.spring_plan',{...settings(digits,side),preset:presetFor(support?.preset),
      frames:support?.count,measured:!!track})
    if(!plan?.rays.length)continue
    const rays=plan.rays.map(ray=>bindRay(plan,ray,track,sample,side))
    const rows=new Float64Array(rays.length*5),out=new Float64Array(rays.length*3)
    active.set(side,time=>{
      invoke(engine.humanoit_spring_indices,time,plan.frames,output(Float64Array,phase))
      const [i,j,low,next]=phase
      for(const [k,{digit,track,angles,offset}] of rays.entries()){
        const base=offset??0
        rows.set([digit,angles[i],angles[j],track[base+low],track[base+next]],5*k)
      }
      invoke(engine.humanoit_sample_springs,input(Float64Array,rows),plan.profile.strength,
        input(Float64Array,phase),output(Float64Array,out))
      const result={}
      for(const [k,{id,digit}] of rays.entries()){
        result[id+'Ip']=out[3*k]
        result[id+'Mtp']=out[3*k+1]
        if(digit)result[id+'Dip']=out[3*k+2]
      }
      return result
    })
  }
  return (time,side)=>active.get(side)?.(time)??{}
}
