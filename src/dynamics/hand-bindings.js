// Each fitted character owns one slot table. The simulation reuses it
// between frames, while callers outside the solver may pass fresh maps.
import {engine,input,inOut,invoke,output,request} from '../blood.js'

const names=request('footloads.hand_slots')
export function bindHandContacts(ids){
  const slots=Int32Array.from(names,name=>{
    const i=ids[name]
    if(i==null)return -1
    if(!Number.isInteger(i)||i<0||i>=0x80000000)throw RangeError('Invalid hand joint')
    return i
  })
  const sides=Uint8Array.from(ids.side,s=>s==='l'?1:s==='r'?2:0)
  return {slots,sides}
}

export function handContact(frame,regions,ids,compliance,pressure,binding=bindHandContacts(ids)){
  const {positions,joints}=frame,{slots,sides}=binding
  const result=new Float64Array(2)
  invoke(engine.humanoit_hand_tips,compliance,+(positions instanceof Float32Array),
    input(Int32Array,slots),input(Uint8Array,sides),input(Float64Array,joints),
    input(Uint32Array,regions.torso),input(Uint32Array,regions.arms),
    input(Uint32Array,regions.legs),input(Uint32Array,regions.hands),
    inOut(Float64Array,positions),inOut(Float64Array,pressure),output(Float64Array,result))
  return {count:result[0],maxOverlap:result[1]}
}
