import {collect,engine,input,invoke,output} from '../blood.js'
import {footAxis} from './sole-samples.js'
import {ankleUnits,solveAnkle} from './ankle-mechanics.js'

const values=a=>input(Float64Array,a)
const indices=a=>input(Uint32Array,a)
const triple=(a,k)=>[a[k],a[k+1],a[k+2]]

// Imported clips may have no measured forces. Bind both soles together
// so a disabled visual response still participates in weight sharing.
export function bindStance({anchor,jointNames}){
  const slots=['foot_l','foot_r','thigh_l','thigh_r'].map(id=>jointNames.indexOf(id))
  const plan=collect(engine.humanoit_bind_support,Uint32Array,6+Math.ceil(anchor.length/3),
    values(anchor),input(Int32Array,slots))
  if(plan.length===1)return ()=>undefined
  return ({positions,joints,seated})=>{
    const out=new Array(2)
    invoke(engine.humanoit_fitted_stance,indices(plan),values(positions),values(joints),+!!seated,
      output(Float64Array,out))
    return out
  }
}

function fit(leg,ends=[]){
  const [,,width,depth]=leg.section(.65)
  const result=new Float64Array(2)
  invoke(engine.humanoit_calf_fit,values([width,depth]),values(ends),output(Float64Array,result))
  const units=ankleUnits(leg.basis.length,result[0],leg.layout.offsets)
  return {units,length:result[1]}
}

export function fittedAnkleUnits(leg){
  return fit(leg).units
}

function bindArea({anchor,triangles},rest,leg){
  const foot=leg.ids.ball*3
  const ends=[...triple(rest.joints,leg.ids.foot*3),...triple(rest.joints,foot)]
  const plan=collect(engine.humanoit_bind_load_area,Uint32Array,1+leg.map.length*6,
    values(anchor),indices(triangles),indices(leg.map))
  return {...fit(leg,ends),foot,plan}
}

export function ankleSystem(body,rest,leg){
  const {units,length,foot,plan}=bindArea(body,rest,leg)
  const data=new Float64Array(4)
  function sole(p,pressure,estimate=false){
    invoke(engine.humanoit_load_center,indices(plan),values(p),values(pressure??[]),+!!estimate,
      output(Float64Array,data))
    if(data[0])return triple(data,1)
  }
  return {units,foot,length,sole}
}

const snapshot=l=>[...l.p,...l.axis,...l.v,...l.angular]
const setting=n=>Number.isFinite(n)?n:100

// Only the preceding world-space measurements are retained. Return
// ordinary arrays so a retained frame survives the next solve and seek.
export function bindCalfLoad(body,rest,leg,index){
  const transverse=footAxis(rest,leg,index)
  const {units,foot,length,plan}=bindArea(body,rest,leg)
  const {basis}=leg
  const data=new Float64Array(70)
  function link(k){
    return {p:triple(data,k),axis:triple(data,k+3),v:triple(data,k+6),accel:triple(data,k+9),
      force:triple(data,k+12),angular:triple(data,k+15),spin:triple(data,k+18),dt:data[1],mass:data[k+21]}
  }
  const reaction=k=>({x:data[k],y:data[k+1],moment:data[k+2]})
  return (frame,{space,load},pressure,{time,settings,solvedLoads},previous)=>{
    const past=previous?.balance
    const history=time==null||past?.time==null?[]:[past.time,past.dt,...snapshot(past.distal),
      ...snapshot(past.proximal),...past.ankle,...past.knee,...past.ankleAxis,...past.shinAxis]
    const geometry=[...space.ankle,...space.knee,...space.out,...triple(frame.joints,foot),...transverse(frame)]
    const control=[length,basis.length,basis.pitch,basis.flexion,space.pitch,space.flexion,load,time??0,
      setting(settings?.weight),setting(settings?.gravity)]
    invoke(engine.humanoit_fitted_calf_load,indices(plan),values(frame.positions??[]),values(pressure??[]),
      values(geometry),values(control),(index?1:0)+(solvedLoads?2:0),values(history),output(Float64Array,data))
    const balance={time,dt:data[1],distal:link(2),proximal:link(24),ankle:triple(data,46),knee:triple(data,49),
      ankleAxis:triple(data,52),shinAxis:triple(data,55),ankleLoad:reaction(58),kneeLoad:reaction(61)}
    const muscle=solveAnkle(units,{angle:data[68],knee:data[69],time,moment:balance.ankleLoad.moment},previous?.muscle)
    return {balance,muscle,force:data[64],arm:data[65],medialArm:data[66],gravity:data[67]}
  }
}
