// Blood resolves mirrored control overrides, spreads, grip and joint limits.
// Add the resulting local rotations to the caller's existing whole-body pose.
import {request} from '../blood.js'
import {templateFor} from '../posing/templates.js'

const keys=request('hands.pose_controls').map(c=>c.id)

function overrides(values){
  const picked={}
  if(values)for(const key of keys){
    const v=values[key]
    if(v!=null)picked[key]=Number.isFinite(v)?v:0
  }
  return picked
}

export function digitAngles(settings={},base,poseId,amount=1){
  const template=templateFor(poseId)?.base??poseId
  const changes=request('hands.pose',{
    pose:typeof template==='string'?template:'',
    amount:Number.isFinite(amount)?amount:0,
    shared:overrides(settings),left:overrides(settings?.left),right:overrides(settings?.right)
  })
  const names=Object.keys(changes)
  if(!names.length)return base
  const result={...base}
  for(const name of names){
    const prior=result[name]
    result[name]=changes[name].map((value,i)=>value+(prior?.[i]??0))
  }
  return result
}
