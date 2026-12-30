// Standalone measurements use the same series element as the ankle solver.
import {request} from '../blood.js'

function sample(op,unit,{arm,kneeArm,projection},activation,previous,dt=0){
  return request('footloads.'+op,{unit,path:{arm,knee_arm:kneeArm,projection},
    activation,previous:previous?.fibre??0,dt})
}
export function equilibrium(unit,path,activation,previous,dt){
  const {knee_moment:kneeMoment,belly,...f}=sample('equilibrium',unit,path,activation,previous,dt)
  return {...f,kneeMoment}
}
export function availability(unit,path,activation,previous,dt){
  return sample('availability',unit,path,activation,previous,dt)
}
