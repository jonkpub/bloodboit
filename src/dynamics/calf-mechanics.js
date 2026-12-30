import {collect,engine,input,invoke,output} from '../blood.js'
import {applyLowerLeg,lowerLeg} from '../extremities/lower-leg.js'
import {calfStiffness} from '../extremities/foot-response.js'
import {ankleSystem} from './calf-load.js'
import {segments,legBalance,solveAnkle} from './ankle-mechanics.js'
import {seatProbe} from './calf-surface-contact.js'
import {calfVolume} from './calf-volume.js'

const values=a=>input(Float64Array,a)
const indices=a=>input(Uint32Array,a)
const result=a=>output(Float64Array,a)
const xyz=v=>[v.x,v.y,v.z]

// A solve owns its history. Keep the actor, pose cache and earlier samples
// untouched, even when applying contact to a captured pose.
export function calfMechanics(body,rest,side,quality){
  const index=side==='right'?1:0
  const leg=lowerLeg(body,rest,index)
  if(!leg)return
  const {basis}=leg
  const {sole,units,foot,length}=ankleSystem(body,rest,leg)
  const faces=collect(engine.humanoit_bind_calf_faces,Uint32Array,1+6*leg.points.length,
    rest.positions.length,indices(body.triangles),indices(leg.points.map(p=>p.k)))
  const triangles=faces.subarray(1)
  const volume=calfVolume(leg,rest.calfPadding?.[index],quality)
  function solve(frame,{digits=frame.digits,mass=70,gravity=9.81,time,vertical,horizontal=0,
    cop,contacts,brace,command,probe,obstacles,iterations,refine,acceleration,planar,actuator}={},prior){
    const p=frame.positions,j=frame.joints
    const {space,load}=leg.sample(frame,frame.dynamics?.loads??frame.footLoads)
    const links=segments(mass,length,basis.length)
    const support=sole(p,frame.dynamics?.pressure??frame.footPressure)
    const last=prior?.owner===volume?prior:null
    const axes=[...xyz(basis.front),basis.out.y,basis.up.y,...xyz(space.out),...xyz(space.up),
      ...xyz(space.front),...xyz(space.ankle),...xyz(space.knee),j[foot],j[foot+1],j[foot+2],
      basis.pitch,basis.flexion,space.pitch,space.flexion]
    const flags=(cop!=null?1:0)+(vertical!=null?2:0)+(time!=null&&last?.ankle.time!=null?4:0)+(support?8:0)
    const data=new Float64Array(12)
    invoke(engine.humanoit_mechanics_frame,values(axes),values([mass,gravity,load,cop??0,vertical??0,
      time??0,last?.ankle.time??0,...(support??[0,0,0])]),flags,result(data))
    const [ax,ay,kx,ky,bx,by,angle,flexion,arm,force,dt,contactX]=data
    const input={ankle:[ax,ay],knee:[kx,ky],ball:[bx,by],gravity,time,
      contacts:contacts??[{p:[contactX,0],x:horizontal,y:force}],...planar}
    let balance=legBalance(links,input,last?.balance)
    const muscle=actuator??solveAnkle(units,{angle,knee:flexion,time,moment:balance.ankleLoad.moment,brace,command},last?.ankle)
    const positions=p.slice()
    // Undo only the previous dynamic response. Static contours, authored
    // padding and the rest of the pose remain in the reference surface.
    const response=digits?.[side]?.calfResponse??digits?.calfResponse
    if(response&&p!==rest.positions)applyLowerLeg(body,rest,{...frame,positions},
      {[side]:{calfResponse:response}},frame.dynamics?.loads??frame.footLoads,undefined,{undo:true})
    if(!acceleration){
      acceleration=new Float64Array(3)
      invoke(engine.humanoit_mechanics_acceleration,values(axes),
        values([balance.proximal.x,balance.proximal.y,links.shank.mass,gravity]),result(acceleration))
    }
    const reference=positions.slice()
    const tissue=volume.simulate(positions,space,muscle,{stiffness:calfStiffness(digits,side),
      probe,obstacles,iterations,refine,acceleration,previous:dt?last.tissue:null,dt})
    const {reactions,center}=tissue.contact
    let tool
    if(reactions){
      const rows=reactions.flatMap(c=>[...c.force,...c.center])
      const out=new Float64Array(4*reactions.length+(center?3:0))
      invoke(engine.humanoit_mechanics_reactions,values(axes),values(rows),values(center??[]),result(out))
      const loads=reactions.map((_,i)=>({segment:'shank',p:[out[4*i],out[4*i+1]],x:out[4*i+2],y:out[4*i+3]}))
      balance=legBalance(links,{...input,contacts:input.contacts.concat(loads)},last?.balance)
      if(center)tool=space.out.clone().fromArray(out,4*reactions.length)
    }
    if(tool)tissue.interface=seatProbe(positions,triangles,tool,probe.radius??.027)
    return {owner:volume,reference,positions,ankle:muscle,balance,tissue,space,tool,arm,force}
  }
  return {leg,units,volume,solve}
}
