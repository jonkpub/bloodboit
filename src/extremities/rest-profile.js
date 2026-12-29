import {request} from '../blood.js'

const keys=['toePacking','toeGather','toeWebDepth']
const portable=value=>typeof value==='number'?(Number.isFinite(value)?value:'__nonfinite__'):value
const numberOrNull=value=>typeof value==='number'&&Number.isFinite(value)?value:null

function pickRelax(relax){
  if(!relax||typeof relax!=='object'||Array.isArray(relax))return undefined
  const out={}
  if(relax.enabled!==undefined)out.enabled=relax.enabled
  if(relax.curl!==undefined)
    out.curl=Array.isArray(relax.curl)?relax.curl.map(numberOrNull):relax.curl
  if(relax.tip!==undefined)out.tip=numberOrNull(relax.tip)
  return out
}

// Send only the three shape influences and the selected side's relax block.
export function restProfile(digits,side){
  const out={}
  if(digits&&typeof digits==='object'){
    for(const key of keys){
      const value=digits[key]
      if(value!==undefined&&value!==null)out[key]=portable(value)
    }
    const local=digits[side]
    if(local&&typeof local==='object'&&!Array.isArray(local)){
      const picked={}
      for(const key of keys){
        const value=local[key]
        if(value!==undefined&&value!==null)picked[key]=portable(value)
      }
      const relax=pickRelax(local.relax)
      if(relax!==undefined)picked.relax=relax
      if(Object.keys(picked).length)out[side]=picked
    }
  }
  return request('hands.identity_rest',{side:typeof side==='string'?side:'',digits:out})
}
