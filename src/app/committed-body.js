import {engine} from '../blood.js'
import {prepareContacts} from '../clothing/contact.js'
import {createDynamics} from '../dynamics/engine.js'

// Publication keeps the authored pose. Recompute only the worn garments'
// pressure, without borrowing the viewport's mutable buffers or recovery state.
export function committedBody(ctx){
  const {model,s}=ctx
  if(!engine.humanoit_prepare_pressure(s.engine==='epic',s.look?.clothing!==false,!!model.baked,s.wardrobe?.items?.length??0))return model
  const contacts=prepareContacts(s.wardrobe,undefined,model)
  if(!engine.humanoit_has_pressure(contacts.garments.length,contacts.patches.length))return model
  return createDynamics(ctx.runtime.root,model).garments(model,s.dynamics,contacts)
}
