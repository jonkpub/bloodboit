import {request} from '../blood.js'
import {digitControls} from './controls.js'

const sides=['left','right']

const portable=value=>typeof value==='number'?(Number.isFinite(value)?value:'__nonfinite__'):value
const numberOrNull=value=>typeof value==='number'&&Number.isFinite(value)?value:null

function pickRelax(relax){
  if(relax===undefined||relax===null)return undefined
  if(typeof relax!=='object'||Array.isArray(relax))return undefined
  const out={}
  if(relax.enabled!==undefined)out.enabled=relax.enabled
  if(relax.curl!==undefined)
    out.curl=Array.isArray(relax.curl)?relax.curl.map(numberOrNull):relax.curl
  if(relax.tip!==undefined)out.tip=numberOrNull(relax.tip)
  return out
}

function pickDigits(digits,part,controls){
  const view={}
  if(!digits||typeof digits!=='object')return view
  for(const {id} of controls){
    const value=digits[id]
    if(value!==undefined&&value!==null)view[id]=portable(value)
  }
  for(const side of sides){
    const local=digits[side]
    if(!local||typeof local!=='object'||Array.isArray(local))continue
    const picked={}
    for(const {id} of controls){
      const value=local[id]
      if(value!==undefined&&value!==null)picked[id]=portable(value)
    }
    if(part==='foot'){
      const relax=pickRelax(local.relax)
      if(relax!==undefined)picked.relax=relax
    }
    if(Object.keys(picked).length)view[side]=picked
  }
  return view
}

function pickDetail(input,fields){
  if(!input||typeof input!=='object'||Array.isArray(input))return undefined
  const out={}
  for(const side of sides){
    const d=input[side]
    if(!d||typeof d!=='object'||Array.isArray(d))continue
    const picked={}
    for(const {id} of fields){
      if(d[id]!==undefined)picked[id]=portable(d[id])
    }
    out[side]=picked
  }
  return out
}

// JSON cannot carry prototypes or non-finite numbers. Reject custom objects
// before dispatch, allow the curl array, and let Blood check the schema.
function plain(value,depth=0){
  if(depth>5)return false
  if(value===null||typeof value!=='object')
    return !['function','symbol','bigint'].includes(typeof value)
  if(typeof value.toJSON==='function')return false
  if(Array.isArray(value))return value.length===5&&value.every(Number.isFinite)
  const proto=Object.getPrototypeOf(value)
  if(proto!==Object.prototype&&proto!==null)return false
  return Object.values(value).every(v=>plain(v,depth+1))
}
const strictReplacer=(key,value)=>
  value===undefined||(typeof value==='number'&&!Number.isFinite(value))?'__identity_nonfinite__':value

// Thin JS adapter. Blood owns parsing, validation, capture, patch calculation
// and comparison. Only relevant digit values, detail fields and metadata cross
// the engine boundary; the host applies the returned patch to its own state.
export function digitIdentities(part,fields,defaults){
  const feet=part==='foot',detailKey=part+'Detail'
  const area=feet?'Feet':'Hands'
  const controls=digitControls.filter(c=>c.area===area).map(c=>{
    const out={id:c.id,area:c.area,kind:c.kind,group:c.group,min:c.min,max:c.max}
    if(Number.isFinite(c.default))out.default=c.default
    return out
  })
  const fieldMeta=fields.map(({id,min,max})=>({id,min,max}))
  const pickDefaults=side=>Object.fromEntries(fields.map(({id})=>[id,defaults[side][id]]))
  const meta={part,controls,fields:fieldMeta,
    defaults:{left:pickDefaults('left'),right:pickDefaults('right')}}
  const invalid=()=>Error(`Invalid ${part} identity.`)
  const selected=side=>{
    if(side==='both')return sides
    if(sides.includes(side))return [side]
    throw Error(`Choose left, right or both ${area.toLowerCase()}.`)
  }
  const call=(operation,payload,replacer)=>{
    try{return request('hands.'+operation,payload,replacer)}
    catch{throw invalid()}
  }
  const slice=state=>{
    const digits=pickDigits(state?.digits,part,controls)
    const detail=pickDetail(state?.look?.[detailKey],fields)
    return detail===undefined?{digits}:{digits,detail}
  }

  function capture(state,side='both'){
    selected(side)
    return call('identity_capture',{...meta,side,state:slice(state)})
  }

  function portableIdentity(identity){
    if(!plain(identity))throw invalid()
    if(identity&&typeof identity==='object'&&!Array.isArray(identity)&&identity.version!==1&&
        Object.keys(identity).every(key=>key==='version'||sides.includes(key)))
      throw Error(`Unsupported ${part} identity version.`)
    return identity
  }
  function validate(identity){
    portableIdentity(identity)
    return call('identity_validate',{...meta,identity},strictReplacer)
  }

  function apply(state,identity,side='both',{pose=feet}={}){
    const targets=selected(side)
    portableIdentity(identity)
    const shared=[]
    if(state?.digits&&typeof state.digits==='object')
      for(const {id} of controls)if(state.digits[id]!=null)shared.push(id)
    const patch=call('identity_apply',
      {...meta,side,pose:Boolean(pose),shared,identity},strictReplacer)
    for(const key of targets){
      const p=patch[key]
      if(!p)throw invalid()
      const local=state.digits[key]??={}
      for(const id of p.clear)delete local[id]
      for(const [id,value] of Object.entries(p.set))local[id]=value
      if(feet)local.relax=p.relax
      if(p.detail){
        state.look??={}
        state.look[detailKey]??={}
        state.look[detailKey][key]=p.detail
      }else if(state.look?.[detailKey]){
        delete state.look[detailKey][key]
        if(!Object.keys(state.look[detailKey]).length)delete state.look[detailKey]
      }
    }
    return state
  }

  function same(state,identity,side='both',{pose=feet}={}){
    selected(side)
    const result=call('identity_same',
      {...meta,side,pose:Boolean(pose),identity,state:slice(state)},strictReplacer)
    return result.same===true
  }

  return {capture,validate,apply,same}
}
