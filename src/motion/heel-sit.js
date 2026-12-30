import {engine,input,inOut,invoke,output} from '../blood.js'
import {calfStiffness} from '../extremities/foot-response.js'
import {kneelPlan} from '../dynamics/kneel-contact.js'
import {applyLowerLeg,lowerLeg} from '../extremities/lower-leg.js'
import {ankleBridge} from '../extremities/ankle-bridge.js'
import {seatedCrease} from '../extremities/knee-fold.js'
import {configure} from '../posing/poses.js'

const noSoleLoad=[0,0]
const values=a=>input(Float64Array,a)
const result=a=>output(Float64Array,a)

// Blood chooses each probe. A host callback evaluates the actual rig
// once at each requested angle, including the full-flexion endpoint.
export function seatedLimit(load,reaction){
  const samples=[],step=new Float64Array(2)
  for(;;){
    invoke(engine.humanoit_seated_limit,load,values(samples),result(step))
    if(step[1])return step[0]
    samples.push(reaction(step[0]))
  }
}

export function heelSitSolver(body,model,s,rig,clip={}){
  const setup=configure(body)
  const slots=['l','r'].flatMap(side=>['thigh','calf','foot','ball'].map(name=>body.jointNames.indexOf(name+'_'+side)))
  const plan=new Float64Array(52),pitch=new Float64Array(2),load=new Float64Array(2),balance=new Float64Array(4)
  invoke(engine.humanoit_bind_seat,values(model.rest.joints),values(model.rest.rotations),input(Uint32Array,slots),result(plan))
  const contacts=['l','r'].map(tag=>kneelPlan(body,model.rest,tag))
  const crease=seatedCrease(body)
  const ankles=[0,1].map(i=>ankleBridge(lowerLeg(body,model.rest,i),model.rest))
  // The top of the foot faces the floor. Standing pressure remains zero.
  const footPressure=new Float32Array(body.anchor.length/3),seatMask=new Float32Array(footPressure.length)
  let limit,weight,compliance,braced
  const stiffness=[1,1]
  function pose(angle,rest,d,options){
    setup(d,'relaxed',{angles:{lowerarm_l:[0,0,-75],lowerarm_r:[0,0,-75]}},rest)
    invoke(engine.humanoit_seat_pose,values(plan),values(pitch),angle,inOut(Float64Array,d))
    const frame=rig(rest,'a',{...options,channels:d,ground:true})
    for(const ankle of ankles)ankle?.(frame)
    return frame
  }
  function reaction({positions,joints,seatMask},apply){
    const mode=(apply?1:0)|(braced?2:0)|(positions instanceof Float32Array?4:0)
    invoke(engine.humanoit_seat_contact,values(contacts[0]),values(contacts[1]),values(joints),
      values([weight,compliance,...stiffness]),mode,apply?inOut(Float64Array,positions):values(positions),
      apply?result(seatMask):values([]),result(balance))
    return balance[3]
  }
  function capture({lower},rest,d,options){
    const {weight:mass=100,gravity=100,softness=100,legs=100}=s.dynamics??{}
    invoke(engine.humanoit_seat_load,+mass,+gravity,+softness,+legs,result(load))
    const left=calfStiffness(s.digits,'left'),right=calfStiffness(s.digits,'right')
    if(limit===undefined||load[0]!==weight||load[1]!==compliance||braced!==clip.braced||left!==stiffness[0]||right!==stiffness[1]){
      limit=undefined
      stiffness[0]=left;stiffness[1]=right
      weight=load[0];compliance=load[1];braced=clip.braced
      invoke(engine.humanoit_seat_pitch,values(plan),values([]),values([]),values([]),result(pitch))
      const p=pose(150,rest,d,options).positions
      invoke(engine.humanoit_seat_pitch,values(plan),values(body.anchor),values(rest.positions),values(p),result(pitch))
      limit=seatedLimit(weight,angle=>{
        const f=pose(angle,rest,d,options)
        applyLowerLeg(body,rest,f,s.digits,noSoleLoad)
        return reaction(f,false)
      })
    }
    const angle=engine.humanoit_seat_progress(limit,lower)
    const frame=pose(angle,rest,d,options)
    return {...frame,footsie:true,airToes:true,digits:s.digits,footPressure,seatMask,footLoads:noSoleLoad,kneel:{angle,weight}}
  }
  capture.contact=frame=>{
    reaction(frame,true)
    const [calf,heel,remaining]=balance
    Object.assign(frame.kneel,{calf,heel,remaining})
    crease(frame)
  }
  return capture
}
