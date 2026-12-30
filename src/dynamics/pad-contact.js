import {request} from '../blood.js'
import {createPlantarField} from './plantar.js'

export const patches=request('footloads.patch_names')

export function createContactStep(soles){
  const feet=soles.map(surface=>({side:surface.side,solve:createPadContact(surface)}))
  return (sample,{floor=0,load=1,left=load,right=load,digits,previousLoad,compression,manual}={})=>{
    for(const {side,solve} of feet){
      const settings=digits?.[side]
      const step=request('footloads.pad_step',{
        share:side==='left'?left:right,response:settings?.padResponse,previous:previousLoad?.[side],
        manual:manual?(manual[side]?.padCompression??manual.padCompression??0):undefined
      })
      if(step)solve(sample(side),settings,{...step,floor,heel:compression?.[side]??0})
    }
  }
}

// Offsets address the samples on one fitted sole. The host decides when
// to gather and scatter those samples into the character's skin buffers.
export function createPadContact(surface){
  const {rest,regions,freedom}=surface
  const groups=patches.map(name=>regions[name])
  let field
  return (frame,settings,step)=>{
    if(frame.surface!==surface)throw Error('Foot contact binding belongs to a different surface.')
    field??=createPlantarField(rest,groups,freedom,surface.heelWeight)
    const chambers=field(frame.positions,frame.pressure,settings,step,true)
    frame.bind()
    return chambers
  }
}
