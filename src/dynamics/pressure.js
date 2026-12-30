import {collect,engine,input,inOut,output} from '../blood.js'
import {createPatch} from './refine.js'
import {createLoadFields} from './loads.js'
import {bindTools,indices,numbers,surfaceTags} from './pressure-tools.js'
export {ringSteps} from './pressure-tools.js'

// Choose one subdivision before applying any displacements. Broad support
// and grip footprints join the normal mask after this cache lookup.
export function createPressure(body,ids,regions,model){
  const tags=surfaceTags(body,ids),patch=createPatch(body)
  const garments=createLoadFields(body,tags,model),contactTools=bindTools(body,ids,tags)
  const mask=new Uint8Array(tags.length),weights=new Float32Array(tags.length)
  const {topology}=body
  const noLoads=[input(Uint8Array,[]),input(Uint8Array,tags),...Array.from({length:6},()=>numbers([]))]
  let capacity=128
  function solve(frame,tools,softness,pressure){
    weights.fill(0);mask.fill(0)
    const plan=contactTools.prepare(frame,tools,softness,mask,weights)
    const loads=garments.prepare(tools,softness,mask,weights,!!plan)
    if(!loads&&!plan)return {bands:[]}
    const region=plan?.refine||loads?.refine?patch(mask):null
    const {positions,normals}=frame
    const mode=+(positions instanceof Float32Array)+2*(normals instanceof Float32Array)+(region?4:0)
    const preview=!!(loads&&tools.pressureMap)
    // Each dense buffer crosses the boundary once. Displacement, guides,
    // floor contact, pressure preview and normal updates share this frame.
    const out=collect(engine.humanoit_pressure_frame,Float64Array,capacity,
      ...(loads?garments.sample(loads,region):noLoads),numbers(plan?.data??[]),
      indices(region?.parents??[]),indices(region?.triangles??(preview||!topology?body.triangles:[])),
      indices(region&&!topology?body.triangles:[]),indices(topology?.offsets??[]),indices(topology?.neighbors??[]),
      numbers(region?weights:[]),numbers(region?positions:[]),mode,+preview,
      region?output(Float64Array,region.positions):inOut(Float64Array,positions),
      inOut(Float64Array,normals),output(Float64Array,region?.normals??[]),output(Float64Array,region?.weights??[]),
      inOut(Float64Array,pressure),inOut(Uint8Array,mask),output(Float64Array,plan?contactTools.guides:[]))
    capacity=Math.max(capacity,out.length)
    if(loads){
      const fields=garments.update(out)
      if(fields.length)frame.garmentPressure=fields
      else if(!plan)return {bands:[]}
    }
    if(region){
      positions.set(region.positions.subarray(0,positions.length))
      frame.refinement=region
    }
    return contactTools.result(plan)
  }
  return Object.assign(solve,{reset:garments.reset,recovering:garments.recovering,retained:garments.retained})
}
