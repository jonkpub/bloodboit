// A material frame shared by the surface response and the optional inspector.
// t = 0 at the ankle, 1 at the knee. x points out of the body, z towards the
// toes. Do not use world height to locate the calf on a posed character.
import {applyCalfVolume,volumeField} from '../dynamics/moving-calf.js'
import {legControls,legPolicy,legMask,legEnvelope,legLift,displaceLeg,undoLeg} from './lower-leg-skin.js'
import {normals} from '../math/mesh.js'
import {bindHeel,calfExcursion} from './lower-leg-heel.js'
import {calfTransmission,legValue as value,lowerLegControls} from './foot-response.js'
import {calfEdits,shapeLeg} from './lower-leg-contours.js'
import {fitLeg} from './lower-leg-fit.js'
import {calfReplay} from '../dynamics/calf-solid.js'
import {calfStep,loadedCalf,lowerLegDrive} from './lower-leg-motion.js'
import {bindCalfLoad,bindStance} from '../dynamics/calf-load.js'
import {calfFibres} from './calf-fibres.js'
import {kneeSurface} from './knee-surface.js'
import {kneeFold} from './knee-fold.js'

const sides=['left','right']
const cache=new WeakMap()
const stations=24

// The generic lag is for regions with no local acceleration response.
// Leave it in the fade band and on the unselected side.
export function movingCalfMask(body,rest,digits){
  let mask
  for(const [i,side] of sides.entries()){
    const gain=.01*value(digits,side,'calfResponse')
    const leg=gain&&lowerLeg(body,rest,i)
    if(!leg||!volumeField(leg,rest.calfPadding?.[i]))continue
    mask??=new Float32Array(body.anchor.length/3)
    legMask(leg,gain,mask)
  }
  return mask
}

export {lowerLegDrive}

// A shape edit may overwrite the same rest buffers. Check only the local
// skin and the joints that define this side's frame and insertions.
function snapshot(array,indices,stride){
  if(!array)return other=>!other
  // Flatten sparse runs once. This guard is hot on both the calf and
  // knee passes, but the rest buffers may be edited in place.
  const offsets=new Uint32Array(indices.length*stride),values=new Float64Array(offsets.length)
  for(let i=0,k=0;i<indices.length;i++)for(let j=0;j<stride;j++,k++){
    offsets[k]=indices[i]*stride+j
    values[k]=array[offsets[k]]
  }
  return other=>{
    if(!other)return false
    for(let i=0;i<offsets.length;i++)if(values[i]!==other[offsets[i]])return false
    return true
  }
}

// In the fitted rest pose collect radial extents in overlapping sections.
// The surfaces in the main renderer never depend on an anatomy asset.
function bindLeg(body,rest,index){
  const fit=fitLeg(body,rest,index)
  if(!fit)return
  const {ids,basis,layout,padded,core:p,map,points,area,section,contact,supportFrame,region}=fit
  const {length}=basis
  const heel=bindHeel(basis,map,section,ids,rest)
  const excursion=calfExcursion(rest,fit,heel)
  const joints=Object.values(ids)
  const skin=snapshot(rest.positions,region,3),pivots=snapshot(rest.joints,joints,3),turns=snapshot(rest.rotations,joints,4)
  const current=other=>skin(other?.positions)&&pivots(other.joints)&&turns(other.rotations)
  // The inspector binds to the muscle envelope, not the outside of the
  // padding. Carry its offset in the rotating shin frame. Under a folded
  // thigh the cover is compressed, mainly on the posterior side.
  let inside
  function envelope(frame,space){
    if(!padded)return frame.positions
    if(frame===rest)return p
    inside??=new Float32Array(p.length)
    inside.set(frame.positions)
    legEnvelope(points,space,basis,inside)
    return inside
  }
  function sample(frame,loads,pressure=frame.dynamics?.pressure??frame.footPressure){
    const {space,load,support}=contact(frame,loads,pressure)
    const drive=lowerLegDrive(basis,space,load,support)
    const {delta,impact}=excursion(frame,space,drive,frame.footImpacts?.[index])
    return {space,drive,delta,support,load,impact}
  }
  const fibres=calfFibres(section,length,points,area,layout,fit.sections)
  const transmission=calfTransmission(rest,index)
  const padding=rest.calfPadding?.[index]??0
  let field
  function skinLift(frame,digits,indices,values,defer){
    const gain=.01*value(digits,sides[index],'calfResponse')*transmission
    const state=frame.calfMotion?.[index]
    values.fill(0)
    if(!gain)return {peak:0,gain}
    const drive=state?.drive??sample(frame,frame.dynamics?.loads??frame.footLoads).drive
    // Cached previews carry the modal coefficients, not the fitted field.
    // Only reuse a live field if it writes to this binding's own points.
    if(drive.solid0!=null&&field===undefined){
      const live=cache.get(rest.positions)?.legs[index]
      if(live?.points===points)field=live.volumeField
      if(field===undefined){
        const input={basis,points,section,layout,padding}
        if(defer?.(input,result=>{field??=result}))return {pending:true}
        field=calfReplay(input).finish()
      }
    }
    const solid=drive.solid0!=null&&field
    // The solid replaces sway and the broad fibre bulge. Use the recorded
    // displacement, not another solve, and omit travel along the shin.
    fibres.push(solid?{...drive,out:0,front:0}:drive,state?.glide??0)
    if(solid){
      for(const p of points)p.dx=p.dy=p.dz=0
      solid.displace(drive)
    }
    return legLift(points,indices,values,gain,state?.fullness??0,solid)
  }
  return {ids,basis,map,points,section,layout,support:supportFrame,sample,heel,current,fibres,skinLift,transmission,envelope}
}

// Fit the muscle layout before posing. A separate outer layer must not
// enlarge the muscle envelope or move the underlying bone landmarks.
export function shapeCalves(body,rest,controls){
  const {calfOffsets,calfPadding,skeleton}=calfEdits(controls)
  if(!skeleton.some(Boolean)&&!calfPadding.some(Boolean))return rest
  const calfSkeleton=[]
  const positions=rest.positions.slice()
  const calfCore=calfPadding.some(Boolean)?positions.slice():null
  for(const [i,c] of controls.entries()){
    if(!skeleton[i]&&!calfPadding[i])continue
    const leg=lowerLeg(body,rest,i)
    if(!leg)continue
    if(skeleton[i])calfSkeleton[i]=Array.from({length:stations+1},(_,j)=>leg.section(j/stations))
    shapeLeg(leg,calfOffsets[i],c?.calfMass||0,calfPadding[i],positions,calfCore)
  }
  return {...rest,positions,calfCore,calfPadding,calfSkeleton,calfOffsets,normals:normals(positions,body.triangles)}
}

export function lowerLeg(body,rest,index){
  if(!rest?.positions||!rest.joints||!body?.anchor||!body.jointNames||!body.triangles)return
  let fit=cache.get(rest.positions)
  if(!fit||fit.anchor!==body.anchor||fit.triangles!==body.triangles||fit.joints!==rest.joints||fit.rotations!==rest.rotations){
    fit={anchor:body.anchor,triangles:body.triangles,joints:rest.joints,rotations:rest.rotations,legs:[]}
    cache.set(rest.positions,fit)
  }
  if(!fit.legs[index]?.current(rest))fit.legs[index]=bindLeg(body,rest,index)
  return fit.legs[index]
}

export function motionLegInputs(digits,base){
  let result=base
  for(const side of sides){
    const amount=legControls(digits,side)
    if(!amount[8]&&!amount[4])continue
    if(result===base)result={left:{...base?.left},right:{...base?.right}}
    for(const [i,{id}] of lowerLegControls.entries()){
      if(amount[i])result[side][id]=amount[i]
    }
    if((amount[3]||amount[4])&&amount[5]!==1)result[side].calfStiffness=amount[6]
  }
  return result
}

// Run *after* the preview's thigh/calf contact, including the leg whose
// controls are off. On other clips only the opted-in leg is affected.
export function finishKnees(body,rest,frame,digits,loads=frame.dynamics?.loads??frame.footLoads,
    pressure=frame.dynamics?.pressure??frame.footPressure){
  if(!rest?.joints||frame.positions===rest.positions)return
  let corrections
  for(let i=0;i<2;i++){
    const amount=legControls(digits,sides[i],frame.kneel)
    const response=.01*amount[4],gain=amount[7]
    if(!gain)continue
    const leg=lowerLeg(body,rest,i)
    if(!leg)continue
    leg.fold??=kneeFold(body,rest,leg,i)
    const delta=leg.fold(frame,gain)
    if(delta)(corrections??=[]).push(delta)
    if(response){
      if(!loads&&!frame.kneel){
        leg.stance??=bindStance(body)
        loads=leg.stance(frame)
      }
      leg.knee??=kneeSurface(body,rest,leg,i)
      const skin=leg.knee(frame,response,loads,amount[5],pressure)
      if(skin)(corrections??=[]).push(skin)
    }
  }
  return corrections
}

// Dynamics skins a second time. Remove the posed response before blending
// joint matrices, then evaluate it once in the solved frame. Never mutate
// a stored pose or copy the skin for characters with the response off.
export function beforeLegIK(body,rest,frame,digits,scratch){
  if(!rest?.joints||frame.positions===rest.positions||!sides.some(side=>{
    const amount=legControls(digits,side)
    return amount[8]||amount[4]
  }))return frame.positions
  undoLeg(frame,scratch)
  applyLowerLeg(body,rest,{...frame,positions:scratch},digits,frame.dynamics?.loads??frame.footLoads,undefined,{undo:true})
  return scratch
}

export function applyLowerLeg(body,rest,frame,digits,loads,pressure,motion){
  const scale=motion?.undo?-1:1
  let states
  for(let i=0;i<2;i++){
    const side=sides[i]
    if(!rest?.joints||frame.positions===rest.positions)continue
    const amount=legControls(digits,side)
    if(!amount[8])continue
    const leg=lowerLeg(body,rest,i)
    if(!leg)continue
    if(!loads&&Number.isFinite(motion?.time)&&amount[3]){
      leg.stance??=bindStance(body)
      loads=leg.stance(frame)
    }
    const sample=leg.sample(frame,loads,pressure)
    const response=scale*.01*amount[3]*leg.transmission
    const previous=motion?.previous?.[i],policy=legPolicy(motion,previous,response)
    let state
    if(policy===1)state=frame.calfMotion?.[i]
    if(policy===2||policy===3){
      if(policy===3)state=previous
      else{
        leg.solveLoad??=bindCalfLoad(body,rest,leg,i)
        const step=calfStep(previous,motion.time,sample,motion.settings,amount[5])
        const load=leg.solveLoad(frame,sample,pressure??frame.dynamics?.pressure??frame.footPressure,motion,previous)
        state=loadedCalf(step,load,previous,sample.space,leg.basis,motion.settings,amount[5])
        state.drive.response=response
      }
      states??=[]
      states[i]=state
    }
    // Suppress ordinary sway only when a fitted volume will replace it.
    // Replay and IK undo must follow the recorded drive, not the checkbox.
    const recorded=policy===1||policy===3
    const moving=state&&(recorded?state.drive.solid0!=null:motion.settings?.calfVolume)&&
      volumeField(leg,rest.calfPadding?.[i])
    const drive=moving?{...state.drive,out:0,front:0}:state?.drive??sample.drive
    if(response)leg.fibres.push(drive,state?.glide??0)
    displaceLeg(leg,sample.space,state,response,amount,scale,frame.positions)
    // Resolve the same material state on playback, replay and IK undo.
    if(response&&moving){
      applyCalfVolume(leg,state,sample.space,frame.positions,motion,i,response,amount[5])
    }
  }
  return states
}
