import {engine,invoke,output} from '../blood.js'

// The scalar ABI uses NaN for a missing target or estimate. Saved targets
// are checked for finite numeric values before they enter the editor.
const status=(s,id)=>engine.humanoit_target(s.targets[id]??NaN,s.fitTargets?.[id]??NaN)
export const estimated=(s,id)=>status(s,id)===1
export const pinned=(s,id)=>status(s,id)===2
export function forgetEstimate(s,id){
  if(!s.fitTargets)return
  delete s.fitTargets[id]
  if(!Object.keys(s.fitTargets).length)delete s.fitTargets
}
export function fitBounds(value,bounds){
  const range=new Float64Array(2)
  invoke(engine.humanoit_fit_bounds,value,bounds.min,bounds.max,output(Float64Array,range))
  return {...bounds,min:range[0],max:range[1]}
}
