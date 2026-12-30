import {engine,input,invoke,output} from '../blood.js'
import {pedalTrack} from './ankle-mechanics.js'
import {calfMechanics} from './calf-mechanics.js'

const values=a=>input(Float64Array,a)
const result=a=>output(Float64Array,a)

// Only keep the current fitted study, its last frame, and one reference
// solve. The trajectory provider may reuse its pose buffers.
export function calfStudy({body,rest,side,digits,sample},fine=false){
  function setup(...angles){
    const data=new Float64Array(2)
    invoke(engine.humanoit_study_setup,+!!fine,values(angles),result(data))
    return data
  }
  const [sides,rows]=setup()
  const fit=calfMechanics(body,rest,side,{sides,rows})
  if(!fit)throw Error('This character needs an articulated lower leg.')
  const {leg,units}=fit,ids=Uint32Array.from(leg.points,p=>p.k)
  let history,previousFrame,free,track,trackLoad
  function angles(t){
    const f=sample(t)
    const {space}=leg.sample(f,f.footLoads)
    return setup(leg.basis.pitch,leg.basis.flexion,space.pitch,space.flexion)
  }
  const [minimum,knee]=angles(0),[limit]=angles(2)
  function pedal(load){
    if(track&&trackLoad===load)return track
    track=pedalTrack(units,minimum,knee,limit,load)
    trackLoad=load
    return track
  }
  function at(settings,k,play=false){
    const {mode,force=0,height=63,brace=0,mass=70,resistance}=settings
    const press=mode==='press',actuator=mode==='drive'?pedal(resistance)[k]:null
    const flags=(press?1:0)+(actuator?2:0)+(play&&previousFrame!=null?4:0)+(fine?8:0)+(free?16:0)
    const plan=new Float64Array(10)
    invoke(engine.humanoit_fitted_study,values([k,minimum,limit,actuator?.angle??0,force,height,brace,mass,
      previousFrame??0,free?.mass??0,free?.brace??0]),flags,result(plan))
    const [t,load,radius,tension,iterations,budget,continuous,reset,time,section]=plan
    const frame=sample(t)
    const probe=load?{force:load,t:section,radius}:undefined
    const args={mass,actuator,digits,brace:tension}
    if(reset){
      const {positions}=fit.solve(frame,{...args,iterations:budget})
      free={mass,brace:tension,positions}
    }
    const solved=fit.solve(frame,{...args,probe,iterations,time,refine:!!(probe&&continuous)},continuous?history:null)
    const before=frame.positions,measures=new Float64Array(2)
    invoke(engine.humanoit_study_measure,input(Uint32Array,ids),values(before),values(solved.positions),
      values(press?free.positions:[]),values([...solved.space.front]),result(measures))
    previousFrame=k
    history=solved
    return {...solved,peak:measures[0],indent:measures[1],before,source:frame,probe,section}
  }
  return {fit,at,pedal}
}
