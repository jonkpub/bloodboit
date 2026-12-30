import {collect,engine,input,inOut,invoke,output,request} from '../blood.js'
import {padControls} from '../extremities/foot-response.js'
import {digitSettings,digitValues,fromValues} from './digit-settings.js'

const padKeys=padControls.map(({id})=>id)
const settings=side=>digitValues(side,padKeys)
const encoder=new TextEncoder()
const values=data=>input(Float64Array,data)
const indices=data=>input(Uint32Array,data)

export const padStrength=side=>engine.humanoit_pad_strength(side?.padResponse??0)

// A disabled response leaves earlier pose and spring keys untouched.
export function motionPadInputs(digits,base){
  const pads=request('footloads.motion_pad',{digits:digitSettings(digits,padKeys)})
  if(!pads)return base
  return {left:{...base?.left,...fromValues(pads.left,padKeys)},
    right:{...base?.right,...fromValues(pads.right,padKeys)}}
}

export function heelSink(side,load,gap=0,previousLoad=load){
  if(gap===Infinity)return 0
  return request('footloads.heel_sink',{side:settings(side),load,gap,previous_load:previousLoad})
}

// Bind the same chamber layout for a standalone plantar solve and the
// layered solver. A contact pass also clears pressure and adds the classic
// deformation in the fraction left by the authored response.
export function createPlantarField(anchor,groups,freedom,heelWeight){
  const lengths=new Uint32Array(8)
  lengths.set(groups.map(group=>group.length))
  const offsets=new Uint32Array(lengths.reduce((sum,n)=>sum+n,0))
  let at=0
  for(const group of groups){offsets.set(group,at);at+=group.length}
  const plan=collect(engine.humanoit_bind_pads,Float64Array,9+11*offsets.length,
    values(anchor),indices(lengths),indices(offsets),values(freedom),values(heelWeight??[]))
  const out=new Float64Array(34)
  return (p,pressure,side,step,contact=false)=>{
    const options=encoder.encode(JSON.stringify({side:settings(side),step}))
    const mode=+contact+2*(p instanceof Float32Array)+4*(pressure instanceof Float32Array)
    invoke(engine.humanoit_fitted_pads,values(plan),values(freedom),input(Uint8Array,options),mode,
      inOut(Float64Array,p),inOut(Float64Array,pressure),output(Float64Array,out))
    if(!out[0])return
    const chambers=[]
    for(let i=0,k=1;i<out[0];i++,k+=3){
      chambers.push({gap:out[k],travel:out[k+1],pressure:out[k+2]})
    }
    return chambers
  }
}
