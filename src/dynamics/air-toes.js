import {collect,engine,input,request} from '../blood.js'
import {toes} from '../extremities/controls.js'
import {createToeRelax} from '../extremities/relax.js'
import {restProfile} from '../extremities/rest-profile.js'
import {bendKeys,springKeys} from './toe-spring.js'
import {digitSettings,digitValues,fromValues} from './digit-settings.js'
export {toeBendLocks} from './toe-spring.js'

const sides=['left','right']
const keys=[...springKeys,...bendKeys]
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const json=value=>input(Uint8Array,encoder.encode(JSON.stringify(value)))
const scalars=value=>input(Float64Array,value)

function controls(digits){
  const data=digitSettings(digits,keys)
  for(const side of sides){
    if(digits?.[side]?.relax?.enabled===true)data[side].relax=restProfile(digits,side)
  }
  return data
}

export function freeToeBends(digits,side){
  const next=request('footloads.free_toe_bends',{digits:digitSettings(digits,bendKeys),side})
  for(const [name,target] of [['shared',digits],['left',digits.left],['right',digits.right]]){
    const values=fromValues(next[name],bendKeys)
    for(const key of bendKeys){
      if(key in values)target[key]=values[key]
      else if(target[key]!=null)delete target[key]
    }
  }
}

// Preserve explicit zeros and the order of inputs in the preview key.
export function motionToeInputs(digits,springsOnly=false){
  const data=request('footloads.motion_toe_inputs',{digits:controls(digits),springs_only:springsOnly})
  if(!data)return
  const result={}
  for(const side of sides){
    const {relax,values}=data[side]
    result[side]=relax?{relax,...values}:values
  }
  return result
}

export function airToes(body,model,digits=model.digits){
  if(!motionToeInputs(digits))return
  const plan=collect(engine.humanoit_bind_air,Float64Array,4096,
    json({joint_names:body.jointNames}),scalars(body.anchor),scalars(model.restJoints))
  const offsets=plan.subarray(30),heights=new Float64Array(offsets.length)
  let relax
  return function apply(source,moving=false){
    const {positions,joints,poseEuler,seated,baked,airToes,planted,rightToe,stance,springPose}=source
    // A baked or already evaluated frame may no longer include the source
    // arrays. Preserve it before acquiring any views on the fitted mesh.
    if(seated||baked||airToes)return source
    const state={moving:!!moving,planted:!!planted,
      right_toe:!!rightToe,stance,has_spring_pose:!!springPose,settled_left:!!springPose?.left,
      settled_right:!!springPose?.right,digits:controls(digits)}
    if(positions.length!==plan[0])throw RangeError('Airborne toe binding belongs to a different mesh.')
    for(let k=0;k<offsets.length;k++)heights[k]=positions[offsets[k]]
    const response=collect(engine.humanoit_air_step,Uint8Array,1024,scalars(plan),json(state),
      scalars(heights),scalars(joints),scalars(poseEuler??[]))
    const turns=JSON.parse(decoder.decode(response))
    if(!turns)return source
    let frame=source
    const pose={}
    for(const side of sides){
      if(!turns[side])continue
      const {amount,profile}=turns[side]
      if(profile.spring)profile.spring.yieldM=profile.spring.yield_m
      relax??=createToeRelax(body,model)
      frame=relax(frame,side,amount,profile,pose[side]={})
    }
    return {...frame,airToes:true,airToePose:pose}
  }
}

// Keep native rotations in the existing local channel arrays. The virtual
// tip hinges travel as surface controls, alongside unrelated authored keys.
export function keepAirToes(project,pose){
  const angles={}
  for(const side of sides)if(pose[side]){
    for(const name of toes)for(const joint of ['01','02']){
      const id=`${name}_${joint}_${side[0]}`
      if(project.angles[id])angles[id]=Array.from(project.angles[id])
    }
  }
  const kept=request('footloads.keep_air_toes',{project:{angles,digits:{}},
    left:digitValues(pose.left,bendKeys),right:digitValues(pose.right,bendKeys)})
  for(const [name,values] of Object.entries(kept.angles)){
    const local=project.angles[name]??=[0,0,0]
    local[2]=values[2]
  }
  for(const side of sides)if(pose[side])Object.assign(project.digits[side],fromValues(kept.digits[side],bendKeys))
}
