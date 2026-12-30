import {collect,engine,input,inOut,invoke,output} from '../blood.js'
import {bindBody} from '../dynamics/body-momentum.js'

const values=data=>input(Float64Array,data)
export const patellaTravel=engine.humanoit_patella_travel()

export function kneeArc(angle,length){
  const arc=new Float64Array(4)
  invoke(engine.humanoit_knee_arc,angle,length,output(Float64Array,arc))
  const [deep,radius,rise,outward]=arc
  return {deep,radius,rise,outward}
}

// The pose supplies the shin frame and any solved moments. Blood moves
// the kneecap, evaluates pressure and returns the exact undo for IK.
export function kneeSurface(body,rest,leg,index){
  const b=leg.basis
  const axes=[...b.knee,...b.out,...b.up,...b.front,b.length,b.flexion,rest.calfPadding?.[index]??0]
  const plan=collect(engine.humanoit_bind_knee,Float64Array,9+Math.ceil(body.anchor.length/3),
    values(body.anchor),input(Uint32Array,body.triangles),values(rest.positions),values(axes),+!!index)
  if(plan.length===1)return ()=>{}
  let capture
  return (frame,gain,loads,stiffness,pressure)=>{
    const {space:s,load}=leg.support(frame,loads)
    const {kneel,positions:p}=frame,calf=frame.calfMotion?.[index]
    const active=!kneel&&calf?.muscle&&calf.balance
    const weighted=Number.isFinite(kneel?.weight)
    const mode=(p instanceof Float32Array?1:0)|(frame.footsie?2:0)|(kneel?4:0)|
      (kneel?.remaining!=null?8:0)|(weighted?16:0)|(active?32:0)
    const state=[...s.up,...s.front,...s.out,...s.knee,...s.ankle,s.flexion,load,gain,stiffness,leg.transmission,
      kneel?.remaining??0,weighted?kneel.weight:0]
    if(active){
      const k=3*leg.ids.ball
      state.push(calf.muscle.kneeMoment,calf.balance.kneeLoad.moment,calf.drive?.response??leg.transmission,
        frame.joints[k],frame.joints[k+2])
    }else state.push(0,0,0,0,0)
    const links=[]
    if(weighted){
      capture??=bindBody(body,rest)??(()=>{})
      for(const {fraction,p} of capture(frame.joints)?.links??[])links.push(fraction,p[0],p[2])
    }
    const delta=frame.footsie?null:new Float32Array(4*plan[1])
    invoke(engine.humanoit_knee_frame,values(plan),values(state),values(links),values(pressure??[]),mode,
      inOut(Float64Array,p),output(Float32Array,delta??[]))
    return delta
  }
}
