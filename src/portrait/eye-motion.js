import {engine,input,output,inOut,invoke,request} from '../blood.js'

const cells=request('motioncapture.eyes.cells')

// Every preview owns its state, including the two independent random streams.
// Return the same mutable frame on each tick for the editor's animation loop.
export function eyeMotion(seed=1){
  const state=new Float64Array(cells)
  invoke(engine.humanoit_eye_init,seed>>>0,output(Float64Array,state))
  const frame={x:0,y:0,blink:0,squeeze:0,pupil:0}
  return function step(dt,pointer){
    invoke(engine.humanoit_eye_advance,inOut(Float64Array,state),dt,+!!pointer,pointer?.x??0,pointer?.y??0)
    frame.x=state[cells-5]
    frame.y=state[cells-4]
    frame.blink=state[cells-3]
    frame.squeeze=state[cells-2]
    frame.pupil=state[cells-1]
    return frame
  }
}

// Resolve the rig's signed controls once, then reuse the output allocation.
export function eyeChannels(names,base){
  const ids=new Uint32Array(request('motioncapture.eyes.bindings',{names}))
  const out=base.slice()
  return ({x,y,blink,squeeze=0})=>{
    invoke(engine.humanoit_eye_apply,input(Uint32Array,ids),{...output(Float64Array,out),data:base},x,y,blink,squeeze)
    return out
  }
}
