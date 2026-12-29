import {request} from '../blood.js'

export function digitPose(q){
  const result=request('handdetail.digit_pose',{q:Array.from(q)})
  if(result===null||result===undefined)throw Error('Invalid hand detail foot pose request.')
  return result
}
