import {engine,input,inOut,invoke,output} from '../blood.js'
import {calfSolid,solidInput} from './calf-solid.js'
import {tissueActivity} from './tissue-activity.js'

const values=a=>input(Float64Array,a)
const xyz=v=>[v.x,v.y,v.z]
const axes=s=>[...xyz(s.out),...xyz(s.up),...xyz(s.front)]

function advance(leg,field,state,space,motion,index,stiffness){
  const {settings:s,time}=motion,last=motion.previous?.[index]?.volume
  const {basis}=leg,d=state.drive
  const drive=[d.medial??d.gastro,d.lateralHead??d.gastro,d.soleus,d.anterior,d.lateral]
  const muscle=state.muscle&&tissueActivity(state.muscle)
  const prior=last?.time!=null?[last.time,last.dt,...xyz(last.center),...(last.velocityCOM?xyz(last.velocityCOM):[])]:[]
  const frame=[...axes(space),...xyz(space.knee),...xyz(space.ankle),basis.out.y,basis.up.y,basis.front.y]
  const settings=[time??0,stiffness,s.gravity??100,s.inertia??65,s.legs??100,s.softness??100,
    s.elasticity??100,s.damping??70]
  const data=new Float64Array(28)
  invoke(engine.humanoit_fitted_motion,values(frame),values(settings),values(prior),values(drive),
    values(muscle?[...muscle.activation,...muscle.strain]:[]),output(Float64Array,data))
  const dt=data[0],center=space.knee.clone().fromArray(data,1)
  const velocityCOM=dt?center.clone().fromArray(data,4):null
  const activity={activation:data.subarray(12,20),strain:data.subarray(20)}
  const result=field.advance(activity,data.subarray(7,10),dt,dt?last:null,data[10],data[11],s.calfProbe)
  return {...result,center,velocityCOM,dt,time}
}

export function volumeField(leg,padding=0){
  if(leg.volumeField===undefined)leg.volumeField=calfSolid({...leg,padding})??null
  return leg.volumeField
}

// Undo and replay use the recorded coefficients. Commit history and
// point edits only after the entire surface was validated and seated.
export function applyCalfVolume(leg,state,space,p,motion,index,gain,stiffness){
  const field=leg.volumeField
  const flags=(motion.undo?1:0)+(motion.settings?.calfVolume?2:0)+(motion.replay?4:0)+(motion.previous?.[index]?8:0)
  const next=engine.humanoit_calf_motion_live(flags)?advance(leg,field,state,space,motion,index,stiffness):null
  const drive=next?.drive??state.drive
  if(drive.solid0==null)return
  const {plan,samples,read}=solidInput(field)
  const contact=(next??state.volume)?.cover.contact
  const belly=Float64Array.from(leg.points,q=>q.belly)
  const data=new Float64Array(1+3*leg.points.length)
  invoke(engine.humanoit_fitted_moving_skin,values(plan),values(samples()),values(belly),values(read(drive)),
    values([...axes(space),gain,state.glide??0,contact?.center??0]),inOut(Float64Array,p),output(Float64Array,data))
  if(next){
    state.volume=next
    Object.assign(state.drive,next.drive)
  }
  if(contact&&!motion.undo&&!motion.replay)contact.seated=data[0]
  for(let i=0;i<leg.points.length;i++){
    const q=leg.points[i],k=1+3*i
    q.baseLift=q.lift
    q.dx=data[k];q.dy=data[k+1];q.dz=data[k+2]
  }
}
