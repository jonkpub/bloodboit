// Only the named lip controls travel between characters. The same id can
// appear in two domains, e.g. upperLip means fullness or movement.
// Validation, defaults and preset state live in humanoit.lips (Blood).
import {request} from '../blood.js'

function clean(value){
  if(typeof value==='number')return Number.isFinite(value)?value:'__HumanoitNonFinite__'
  if(Array.isArray(value))return value.map(clean)
  if(value&&typeof value==='object'){
    const out={}
    for(const [key,item] of Object.entries(value))out[key]=clean(item)
    return out
  }
  return value
}
function call(operation,payload){
  const reply=request('lips.'+operation,clean(payload))
  if(!reply||reply.ok!==true)throw Error(reply?.error??'Invalid lip preset.')
  return reply.result
}
const headPayload=head=>({
  preset:head?.preset??'',
  values:head?.values??{},
  anatomy:{left:head?.anatomy?.left??{},right:head?.anatomy?.right??{}},
  expression:head?.expression
})
const statePayload=s=>({
  engine:s.engine??'',
  hasHead:!!s.head,
  head:s.head?headPayload(s.head):{},
  look:s.look??{}
})
function replaceMap(target,source){
  for(const key of Object.keys(target))if(!Object.hasOwn(source,key))delete target[key]
  Object.assign(target,source)
}

export function captureLipPreset(s){
  return call('capture_preset',statePayload(s))
}

export function checkedLipRecipe(row){
  return call('check_recipe',{row})
}

export function checkedLipPreset(row){
  return call('check_preset',{row})
}

export function applyLipPreset(s,recipe,withPose=true){
  const next=call('apply_preset',{state:statePayload(s),recipe,withPose:!!withPose})
  const {head}=s
  replaceMap(head.values??={},next.head.values)
  const layers=head.anatomy??={}
  replaceMap(layers.left??={},next.head.anatomy.left)
  replaceMap(layers.right??={},next.head.anatomy.right)
  if(withPose)head.expression={...next.head.expression}
  delete s.look.lipMap
  Object.assign(s.look,next.look)
}

export function matchesLipPreset(current,recipe,withPose=true){
  return call('matches_preset',{current,recipe,withPose:!!withPose})
}
