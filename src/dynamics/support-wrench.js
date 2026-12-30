// Leave every unbalanced force and moment in the reported residual.
import {request} from '../blood.js'

export function groundSupport(body,soles,contact,friction,previous,total){
  const {centre,force,moment,duration,travel,turn}=body
  const links=body.links.map(({name,p,pivot,force,spin})=>({name,p,pivot,force,spin}))
  const result=request('dynamics.ground_support',{
    body:{centre,force,moment,duration,travel,turn,links},
    soles,contact,friction,previous:previous?.driver,total
  })
  result.cop??=undefined
  for(const foot of result.contacts)for(const patch of foot)if(!patch.name)patch.name=undefined
  return result
}
