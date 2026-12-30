// World-space kinematics are measured in Blood. Keep snapshots as ordinary
// arrays so the worker can retain them after the rig reuses its buffers.
import {engine,input,invoke,output,request} from '../blood.js'

const model=request('dynamics.body_model')
const triple=(a,k)=>[a[k],a[k+1],a[k+2]]
const row=data=>input(Float64Array,data)
const zero=[0,0,0]
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const carryDefaults=model.defaults
export function carrySettings(source){
  const values={}
  for(const key of Object.keys(carryDefaults))if(Number.isFinite(source?.[key]))values[key]=source[key]
  return {cargo:request('dynamics.cargo',values)}
}

// 18 input markers; the result contains the carrier followed by 14 links.
// Bind radii once so limb stretch in a motion key cannot alter the inertia.
export function bindBody({jointNames},rest){
  const ids=model.markers.map(name=>jointNames.indexOf(name))
  if(ids.some(i=>i<0))return
  const points=new Float64Array(3*ids.length)
  const data=new Float64Array(14+model.links.length*11)
  let radii=[]
  function read(joints){
    for(const [i,id] of ids.entries()){
      const k=id*3
      points[3*i]=joints[k];points[3*i+1]=joints[k+1];points[3*i+2]=joints[k+2]
    }
    try{
      invoke(engine.humanoit_capture_body,row(points),row(radii),output(Float64Array,data))
    }catch(e){
      if(e instanceof RangeError)return false
      throw e
    }
    return true
  }
  if(!read(rest.joints))return
  radii=[data[13],...model.links.map((_,i)=>data[15+11*i])]
  return joints=>{
    if(!read(joints))return
    const links=model.links.map((name,i)=>{
      const k=14+11*i
      return {name,fraction:data[k],r:data[k+1],p:triple(data,k+2),axis:triple(data,k+5),pivot:triple(data,k+8)}
    })
    return {links,hip:triple(data,0),left:triple(data,3),front:triple(data,6),up:triple(data,9),
      width:data[12],radius:data[13]}
  }
}

export function sumWrench(links,about){
  const raw=new Float64Array(9*links.length),data=new Float64Array(6)
  for(const [i,{p,force,spin}] of links.entries()){
    raw.set(p,9*i);raw.set(force,9*i+3);if(spin)raw.set(spin,9*i+6)
  }
  invoke(engine.humanoit_sum_momentum,row(raw),row(about),output(Float64Array,data))
  return {force:triple(data,0),moment:triple(data,3)}
}

const linkHistory=({p,axis,v,angular})=>[...p,...axis,...v,...angular]
export function linkMomentum(p,axis,m,inertia,gravity,dt,span,before,extra){
  const values=[...p,...axis,m,inertia,gravity,dt,span,...(extra??zero)]
  const data=new Float64Array(15)
  invoke(engine.humanoit_link_momentum,row(values),row(dt?linkHistory(before):[]),output(Float64Array,data))
  return {p,axis,v:triple(data,0),accel:triple(data,3),force:triple(data,6),angular:triple(data,9),spin:triple(data,12)}
}

export function bodyMomentum(pose,time,{mass=70,gravity=9.81,cargo=carrySettings().cargo},prior){
  if(!pose||mass+cargo.kg<=0)return
  const {links,hip,left,front,up,width,radius}=pose
  const key=[mass,gravity,cargo.kg,...(cargo.kg?[cargo.front,cargo.side,cargo.height]:[])].join()
  const params=[time,mass,gravity,cargo.kg,cargo.front,cargo.side,cargo.height]
  const values=[...hip,...left,...front,...up,width,radius]
  for(const l of links)values.push(l.fraction,l.r,...l.p,...l.axis,...l.pivot)
  const history=[]
  if(key===prior?.key){
    history.push(prior.time,prior.dt,...prior.left,...prior.speed,...prior.omega,...prior.links[0].pivot)
    for(const l of prior.links)history.push(...linkHistory(l))
  }
  const count=links.length+(cargo.kg?1:0)
  const data=new Float64Array(27+13*count)
  invoke(engine.humanoit_body_momentum,row(values),row(params),row(history),output(Float64Array,data))
  const payload=triple(data,15)
  const samples=Array.from({length:count},(_,i)=>{
    const k=27+13*i
    const {name,p,pivot,axis}=links[i]??{name:'cargo',p:payload,pivot:hip,axis:zero}
    return {name,p,pivot,m:data[k],v:triple(data,k+1),axis,angular:triple(data,k+4),
      spin:triple(data,k+7),force:triple(data,k+10)}
  })
  return {time,dt:data[0],key,left,links:samples,speed:triple(data,3),omega:triple(data,6),
    travel:triple(data,9),turn:triple(data,12),duration:data[1],mass:data[2],person:mass,
    load:cargo.kg,payload,centre:triple(data,18),force:triple(data,21),moment:triple(data,24)}
}

// At centred differences retain the preceding lever arms and the newest
// forces. The first two frames both show the initial equilibrium.
export function centredMomentum(now,previous){
  if(!now.dt)return now
  if(!now.duration)return previous
  const links=previous.links.map((link,i)=>({...link,force:now.links[i].force,spin:now.links[i].spin}))
  const {duration,travel,turn}=now
  return {...previous,links,dt:duration,duration,travel,turn,...sumWrench(links,previous.centre)}
}

export function rootDriver({duration,travel,turn},pelvis,prior){
  return request('dynamics.root_driver',{duration,travel,turn,pelvis,prior})
}

export function proximalLoads(body,contacts){
  return request('dynamics.proximal_loads',{body,contacts})
}
