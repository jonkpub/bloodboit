// Keep the editor's sparse running/flight records and original speed array.
// The impulse, slew limiter and landing clock are evaluated together in Blood.
import {request} from '../blood.js'

function pace(p){
  if(!p)return
  const {side,alternating}=p
  if(side){
    const {fromAir,stance,stanceTime,impulse,load,skew}=p
    return {side,fromAir,stance,stanceTime,impulse,load:load??undefined,skew,alternating}
  }
  const {air,duration,mismatch,prior,complete}=p
  return {side,air,duration:duration||undefined,mismatch,prior:prior||undefined,alternating,
    complete:prior?complete:undefined}
}

export function normalSupport({dt=0,mass,force,speed},contact,gravity,prior){
  const result=request('dynamics.normal_support',{
    dt,mass,vertical:force[1],speed,contact,gravity,prior:dt?prior:null
  })
  result.speed=speed
  if(dt&&prior)result.pace=pace(result.pace)
  else delete result.pace
  return result
}
