// SI units. Positive sagittal moment is plantar flexion. Projection into
// a turning actor's frame follows differentiation of the world positions.
import {engine,input,invoke,output,request} from '../blood.js'

export function segments(mass,foot,shin){
  return request('footloads.segments',{mass,foot,shin})
}

const vector=([x,y,z=0])=>({x,y,z})
const components=({x,y,z},n)=>n===2?[x,y]:[x,y,z]
function segmentState(state,convert){
  const {p,world,v,accel}=state
  return {...state,p:convert(p,true),world:convert(world),v:convert(v),accel:convert(accel)}
}

export function legBalance(links,{ankle,knee,ball,contacts=[],gravity=9.81,time,forward},last){
  const result=request('footloads.leg_balance',{
    links,ankle:vector(ankle),knee:vector(knee),ball:vector(ball),gravity,time:time??0,
    contacts:contacts.map(({p,x,y,spin=0,segment})=>({p:vector(p),x,y,spin,is_shank:segment==='shank'})),
    forward:forward?{c:forward(1,0),s:forward(0,1)}:null,
    last:time==null||last?.time==null?null:{
      time:last.time,ankle_load:last.ankleLoad,knee_load:last.kneeLoad,
      distal:segmentState(last.distal,vector),proximal:segmentState(last.proximal,vector)
    }
  })
  const convert=(p,projected)=>components(p,projected&&forward?2:ankle.length)
  return {time,distal:segmentState(result.distal,convert),proximal:segmentState(result.proximal,convert),
    ankleLoad:result.ankle_load,kneeLoad:result.knee_load}
}

export function ankleUnits(length,areaScale=1,offsets={}){
  return request('footloads.ankle_units',{length,area_scale:areaScale,offsets:offsets??{}})
}

export function anklePath(unit,angle,knee){
  const {arm,knee_arm:kneeArm,projection}=request('footloads.ankle_path',{unit,angle,knee})
  return {arm,kneeArm,projection}
}

// The solver accepts authored muscles, including disabled and rescaled
// heads. Only the quantities needed on the next tick cross back as history.
function motorUnits(units){
  if(!units.length||units.length>64)throw RangeError('Invalid ankle unit count')
  const values=new Float64Array(7*units.length)
  for(let i=0;i<units.length;i++){
    const u=units[i]
    values.set([u.l0,u.width,u.tendon,u.scale,u.max,+(u.posterior??false),+(u.biarticular??false)],7*i)
  }
  return values
}

function motor(units,last,controls){
  if(last&&last.fibres?.length!==units.length)throw RangeError('Invalid ankle history or unit count')
  const values=motorUnits(units)
  const history=new Float64Array(last?3+3*units.length:0)
  if(last)history.set([last.time,last.angle,last.omega??0])
  for(let i=0;i<units.length;i++){
    if(last){
      const f=last.fibres[i]
      if(!f)throw RangeError('Missing fibre history')
      history.set([f.activation,f.fibre,f.belly?.confidence??-1],3+3*i)
    }
  }
  const data=new Float64Array(13+20*units.length)
  invoke(engine.humanoit_fitted_ankle,input(Float64Array,values),input(Float64Array,history),
    input(Float64Array,controls),output(Float64Array,data))
  return readMotor(units,data,controls.length===8)
}

function readMotor(units,data,pedal){
  const [time,angle,knee,drive,torque,moment,residual,achilles,kneeMoment,energy,omega,net,stop]=data
  const fibres=units.map(({name},i)=>{
    const k=13+i*20
    const f={name,activation:data[k],force:data[k+1],active:data[k+2],passive:data[k+3],
      fibre:data[k+4],ratio:data[k+5],velocity:data[k+6],slack:data[k+7],strain:data[k+8],
      extension:data[k+9],energy:data[k+10],moment:data[k+11],kneeMoment:data[k+12],arm:data[k+13],error:data[k+14]}
    if(data[k+15]>=0)f.belly={confidence:data[k+15],activation:data[k+16],ratio:data[k+17],
      fibre:data[k+18],slack:data[k+19]}
    return f
  })
  const result={time,angle,knee,input:drive,torque,moment,residual,achilles,kneeMoment,energy,fibres}
  if(pedal)Object.assign(result,{omega,net,stop})
  return result
}

export function solveAnkle(units,{angle,knee=0,moment=0,time,brace=0,command},last){
  const controls=[angle,knee,moment,time??0,brace]
  if(command!=null)controls.push(command)
  if(!controls.every(Number.isFinite))throw RangeError('Invalid ankle input')
  const state=motor(units,time==null||last?.time==null?null:last,controls)
  state.time=time
  return state
}

export function pedalStep(units,last,{dt,command,load,inertia=.22,damping=3,limit=.45,minimum=0,knee=0}){
  try{
    return motor(units,last,[dt,command,load,inertia,damping,limit,minimum,knee])
  }catch(cause){
    throw RangeError('Invalid pedal step',{cause})
  }
}

// Integrate 480 motor steps inside one call. Every fourth state is a
// public frame of the four-second, 30 Hz study.
export function pedalTrack(units,minimum,knee,limit,load){
  const stride=13+20*units.length
  const data=new Float64Array(121*stride)
  invoke(engine.humanoit_study_pedal,input(Float64Array,motorUnits(units)),
    input(Float64Array,[minimum,knee,limit,load]),output(Float64Array,data))
  return Array.from({length:121},(_,i)=>readMotor(units,data.subarray(i*stride,(i+1)*stride),true))
}
