import {Vector3} from 'three'
export {handContact} from './hand-bindings.js'

export const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
export const at=(p,i)=>new Vector3().fromArray(p,i*3)
export const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}

export const segments={torso:['pelvis','spine_05'],neck:['neck_01','head']}
for(const side of ['l','r']){
  for(const [name,a,b] of [['thigh','thigh','calf'],['calf','calf','foot'],['foot','foot','ball'],
    ['upperarm','upperarm','lowerarm'],['forearm','lowerarm','hand'],['palm','hand','middle_01']]){
    segments[name+'_'+side]=[a+'_'+side,b+'_'+side]
  }
  for(const name of ['thumb','index','middle','ring','pinky'])segments[name+'_'+side]=[name+'_01_'+side,name+'_03_'+side]
}
export function zone(name){
  if(/toe|^foot|^ball/.test(name))return 'feet'
  if(/^(hand|thumb|index|ring|middle|pinky|wrist)/.test(name))return 'hands'
  if(/arm|elbow/.test(name))return 'arms'
  if(/thigh|calf|knee/.test(name))return 'legs'
  return 'torso'
}
export function segmentFrame(key,ids,joints){
  const [a,b]=segments[key]
  const start=at(joints,ids[a]),axis=at(joints,ids[b]).sub(start)
  const length=axis.length()
  return {start,axis:axis.normalize(),length}
}
export function nearestSegment(point,ids,joints,allowed){
  let best=Infinity,result
  for(const key of Object.keys(segments)){
    if(allowed&&key!==allowed)continue
    const {start,axis,length}=segmentFrame(key,ids,joints)
    const t=clamp(point.clone().sub(start).dot(axis)/length,0,1)
    const d=point.distanceTo(start.addScaledVector(axis,t*length))
    if(d<best){best=d;result={key,t}}
  }
  return result
}
