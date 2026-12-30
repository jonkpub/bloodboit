import {createPoser} from '../posing/index.js'
import {createRetargeter} from '../motion/retarget.js'
import {loadClip} from '../motion/clip.js'
import {digitAngles} from '../extremities/angles.js'
import {digitPresets} from '../extremities/controls.js'
import {fingerJoint} from './fit-weights.js'
export {motionMetric} from './fit-weights.js'

const gestures={stride:'fist',squat:'hold',contrapposto:'pinch',reach:'point',relaxed:'fan',t:'open'}
const idleSamples=5

// The native pose sweeps barely bend the fingers. Reuse their even samples
// for extension and the final sample for a different gesture on each sweep.
// Keep wrists, arms and toes on their original trajectories.
export function fitFingerAngles(id,step){
  if(step%2)return
  const key=step===8?gestures[id]:'open'
  const angles=digitAngles(digitPresets[key].values,undefined,id,step/8)
  return Object.fromEntries(Object.entries(angles).filter(([name])=>fingerJoint(name)))
}

// Body motions distinguish two nearby bind joints that appear identical in
// expression space. Use original retargeting and corrective palettes.
export async function bodyMotionBasis(b,m,state,progress,load=loadClip){
  const idle=await load('Idle')
  const basis=[]
  const pose=createPoser({...b,...m.skin,poseSkin:null})
  const options={clearance:false,correctives:true,detail:state.custom?state.detail:null}
  // Exercise shoulders, legs and spine across six native poses and retain
  // subtle motion from Idle. Copy the palette before the next evaluation.
  const poses=Object.keys(gestures)
  const count=poses.length*8+idleSamples
  for(const id of poses){
    for(let step=1;step<=8;step++){
      const angles=fitFingerAngles(id,step)
      basis.push(pose(m.rest,id,{...options,amount:step/8,angles}).skinMatrices.slice())
    }
    await progress?.(basis.length/count)
  }
  const convert=createRetargeter(b,m.rest),sample=idle.sampler({rig:b})
  const channels=new Float64Array(9*b.jointNames.length)
  for(let i=0;i<idleSamples;i++){
    const keys=sample(idle.length*(i+.23)/idleSamples)
    channels.fill(0)
    convert(keys.rotations,keys.translations,channels)
    basis.push(pose(m.rest,'a',{...options,channels}).skinMatrices.slice())
  }
  await progress?.(1)
  return basis
}
