import {Vector3} from 'three'
import {request} from '../blood.js'

// The pick is a point in posed model space, not a vertex to follow.
// Reuse exactly the same disc for the guide and for offline samples.
export function supportDisc({point,inward,mode='tangent',offset=0,radius}){
  const values=request('dynamics.support_disc',{point,inward,mode,offset,radius})
  return {center:new Vector3().fromArray(values),axis:new Vector3().fromArray(values,3),radius:values[6]}
}
