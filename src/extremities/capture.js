import {createPoser} from '../posing/index.js'
import {digitAngles} from './angles.js'
import {createFolds} from './folds.js'
import {createFootContact} from './foot-contact.js'
import {request} from '../blood.js'

// Evaluate the same local angles, fitted axes, corrective skin and pad finish
// as the editor. Keep the ankle in the fitted rest frame until registration.
export function createFootCapture(body,source){
  const plan=request('handdetail.capture_plan',{has_rest:source.rest!=null})
  if(plan===null||plan===undefined)throw Error('Invalid hand detail capture plan request.')
  const rest=plan.use_source_rest?source.rest:source
  const solve=createPoser(body)
  const finish=createFolds(body)
  const contact=createFootContact(body)
  let frame
  return {
    pose(digits={}){
      const angles=digitAngles(digits,undefined,plan.pose)
      frame=solve(rest,plan.pose,{angles,reference:plan.reference,
        correctives:plan.correctives,clearance:plan.clearance,ground:plan.ground})
      finish(frame,digits,{ground:plan.finish_ground,rest})
      return frame.positions
    },
    get frame(){return frame},
    contact:contact.apply,pressure:contact.pressure
  }
}
