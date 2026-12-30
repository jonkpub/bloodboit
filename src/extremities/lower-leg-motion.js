import {engine,input,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)
const setting=(v,fallback)=>Number.isFinite(v)?v:fallback
const controls=(s,k)=>values([setting(s?.inertia,65),setting(s?.legs,100),setting(s?.softness,100),
  setting(s?.damping,70),setting(s?.elasticity,100),k])

export function lowerLegDrive(bind,frame,load,support){
  const pose=[bind.pitch,bind.flexion,frame.pitch,frame.flexion,load]
  if(support)pose.push(support.heel,support.forefoot)
  const out=new Float64Array(9)
  invoke(engine.humanoit_fitted_leg_drive,values(pose),output(Float64Array,out))
  const [gastro,soleus,anterior,lateral,achilles,flex,lift,reach,free]=out
  return {gastro,soleus,anterior,lateral,achilles,flex,lift,reach,free}
}

// A solved drive includes the measured support. Keep its pose input
// separate so that the load is never fed back into the activation filter.
export function calfStep(last,time,{space,drive,load,impact=0},settings,stiffness=1){
  const {pitch,flexion,hip,ankle}=space
  const frame=[time,pitch,flexion,hip.y,ankle.y,load,impact]
  const d=last?.poseDrive??last?.drive
  const previous=Number.isFinite(last?.time)?[last.time,last.pitch,last.flexion,last.hip,last.ankle,
    last.load,last.impact,d.gastro,d.soleus,d.anterior,d.lateral,last.fall,last.brake,last.glide,last.speed,last.fullness]:[]
  const pose=[drive.gastro,drive.soleus,drive.anterior,drive.lateral,drive.achilles,drive.flex,drive.lift,drive.slide??0]
  const out=new Float64Array(13)
  invoke(engine.humanoit_calf_step,values(frame),values(pose),values(previous),controls(settings,stiffness),
    output(Float64Array,out))
  const [gastro,soleus,anterior,lateral,achilles,slide,fall,brake,propel,glide,speed,fullness,continuous]=out
  const target=continuous?{...drive,gastro,soleus,anterior,lateral,achilles,slide}:{...drive}
  return {time,pitch,flexion,hip:hip.y,ankle:ankle.y,load,impact,drive:target,fall,brake,propel,glide,speed,fullness}
}

export function loadedCalf(next,load,last,space,basis,settings,stiffness=1){
  const {drive:poseDrive}=next,{muscle,balance}=load
  const data=[poseDrive.gastro,poseDrive.soleus,poseDrive.anterior,next.impact,basis.length,load.force,
    load.arm,load.medialArm,load.gravity,balance.dt,balance.proximal.dt]
  const fibres=[]
  for(let i=0;i<3;i++){
    const f=muscle.fibres[i],b=f.belly??f
    fibres.push(f.strain,b.ratio,b.slack??0,b.fibre??0,f.extension)
  }
  fibres.push(muscle.fibres[3].activation)
  const {out,front}=space
  const axes=[out.x,out.y,out.z,front.x,front.y,front.z,basis.out.y,basis.front.y,...balance.proximal.accel]
  const d=last?.drive
  const previous=d?[d.longus??0,d.brevis??0,d.anterior,d.out??0,d.front??0,last.out??0,last.front??0]:[]
  const result=new Float64Array(17)
  invoke(engine.humanoit_loaded_calf,values(data),values(fibres),values(axes),values(previous),
    controls(settings,stiffness),output(Float64Array,result))
  const [medial,lateralHead,gastro,soleus,anterior,longus,brevis,lateral,medialTravel,lateralTravel,
    soleusTravel,achilles,taut]=result
  const drive={...poseDrive,medial,lateralHead,gastro,soleus,anterior,longus,brevis,lateral,medialTravel,
    lateralTravel,soleusTravel,achilles,taut,out:result[13],front:result[14]}
  return {...next,...load,poseDrive,drive,out:result[15],front:result[16]}
}
