import {engine,input,inOut,invoke,output} from '../blood.js'
import {bindHandContacts} from './hand-bindings.js'

// Use the open hand to bind eligible triangles. Store only the selected
// topology across frames, so a curled finger never becomes a palm sample.
export function createPalmContact(body,model,ids,regions,binding=bindHandContacts(ids)){
  const {slots,sides}=binding
  const {skin,restJoints,restPositions}=model
  const names=new TextEncoder().encode(JSON.stringify(body.jointNames))
  // Nine header words, disjoint hand vertices and faces. Unclassified
  // arm samples may be eligible on both sides.
  const data=new Uint32Array(9+regions.hands.length+body.triangles.length+2*regions.arms.length)
  invoke(engine.humanoit_palm_bind,input(Int32Array,slots),input(Uint8Array,sides),
    input(Float64Array,restJoints),input(Float64Array,restPositions),input(Uint8Array,names),
    input(Uint32Array,body.triangles),input(Uint32Array,skin.offsets),input(Uint32Array,skin.jointIds),
    input(Uint32Array,regions.arms),input(Uint32Array,regions.hands),output(Uint32Array,data))

  const plan=data.slice(0,data[0])
  return (frame,softness,pressure)=>{
    if(plan.length===1||softness<=0)return
    invoke(engine.humanoit_palm_apply,softness,input(Int32Array,slots),input(Uint32Array,plan),
      input(Float64Array,frame.joints),inOut(Float64Array,frame.positions),inOut(Float64Array,pressure))
  }
}
