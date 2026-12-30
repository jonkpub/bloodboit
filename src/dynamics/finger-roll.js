import {engine,input,inOut,invoke} from '../blood.js'
import {bindHandContacts} from './hand-bindings.js'

// The tip pass has already spent part of each sample's travel budget.
export function rollFingerPads(frame,ids,regions,compliance,pressure,binding){
  if(!(compliance>0))return
  const {slots,sides}=binding??bindHandContacts(ids)
  invoke(engine.humanoit_hand_roll,compliance,input(Int32Array,slots),input(Uint8Array,sides),
    input(Float64Array,frame.joints),input(Float64Array,frame.rotations),input(Uint32Array,regions.arms),
    inOut(Float64Array,frame.positions),inOut(Float64Array,pressure))
}
