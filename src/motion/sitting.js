import {engine,input,output,inOut,invoke,request} from '../blood.js'
import {configure} from '../posing/poses.js'
import {digitAngles} from '../extremities/angles.js'
import {digitPose} from '../extremities/captured-toes.js'
import {createFolds} from '../extremities/folds.js'
import {createFootContact} from '../extremities/foot-contact.js'

export const sitting=request('seated.sitting_info')
const {frames,fps}=sitting

export function seatedTrack(bytes,idle){
  const data=new Float32Array(bytes)
  try{invoke(engine.humanoit_seated_track,input(Float32Array,data))}
  catch(cause){throw Error('Invalid seated foot track',{cause})}
  return {...sitting,sampler(options){
    const sample=idle.sampler(options),q=new Float32Array(60),timing=new Float64Array(2)
    const first=sample(0).raw.slice()
    const feet={right:q.subarray(0,30),left:q.subarray(30)}
    return time=>{
      const frame=Math.max(0,Math.min(frames-1,time*fps)),k=Math.floor(frame)
      const rows=data.subarray(k*60,(k+2)*60)
      invoke(engine.humanoit_seated_frame,input(Float32Array,rows),frame-k,idle.length,time,
        output(Float32Array,q),output(Float64Array,timing))
      const [seconds,weight]=timing,keys=sample(seconds)
      if(weight<1)invoke(engine.humanoit_seated_blend,input(Float64Array,first),inOut(Float64Array,keys.raw),weight)
      return {...keys,feet,weight}
    }
  }}
}

// Bind the rig once. Only the current frame and numeric control rows cross
// the WASM boundary when the solver asks the renderer for the two passes.
export function seatedRig({jointNames,anchor}){
  const upper=request('seated.upper_joints',{names:jointNames})
  const offsets=Uint32Array.from(upper,j=>j.at),gains=Float64Array.from(upper,j=>j.gain)
  const indices=new Uint32Array(anchor.length/3),sizes=new Uint32Array(2)
  invoke(engine.humanoit_seated_soles,input(Float32Array,anchor),output(Uint32Array,indices),output(Uint32Array,sizes))
  const right=indices.subarray(0,sizes[0]),left=indices.subarray(sizes[0],sizes[0]+sizes[1])
  const calf=jointNames.indexOf('calf_r')*3+1,thigh=jointNames.indexOf('thigh_r')*3+1
  const values=new Float64Array(5)
  return {
    adjust(d,neutral,idle,weight){
      invoke(engine.humanoit_seated_upper,inOut(Float64Array,d),input(Float64Array,neutral),
        input(Float64Array,idle),input(Uint32Array,offsets),input(Float64Array,gains),weight)
    },
    support({positions,joints},feet,digits){
      const args=[feet.right[24],feet.left[24],joints[calf],joints[thigh],
        digits.right.padCompression??70,digits.left.padCompression??70]
      invoke(engine.humanoit_seated_support,input(Float32Array,positions),input(Uint32Array,right),
        input(Uint32Array,left),input(Float64Array,args),output(Float64Array,values))
      const [r,l,arm,rightGain,leftGain]=values
      feet.right.correction=r
      feet.left.correction=l
      return {arm,pressure:{digits,right:rightGain,left:leftGain}}
    },
  }
}

export function seatedSolver(body,model,s,rig,convert,sample){
  const setup=configure(body),finish=createFolds(body),contact=createFootContact(body)
  const binding=seatedRig(body)
  const neutral=new Float64Array(body.jointNames.length*9),idle=neutral.slice()
  const zero=sample(0)
  convert(zero.rotations,zero.translations,neutral)
  return (keys,rest,d,options)=>{
    const {feet,weight}=keys
    const digits={...s.digits}
    for(const side in feet){
      feet[side].correction=0
      digits[side]={...digits[side],...digitPose(feet[side])}
    }
    idle.fill(0)
    convert(keys.rotations,keys.translations,idle)
    const angles=digitAngles(digits,undefined,'sitting')??{}
    function solve(){
      setup(d,'sitting',{feet,angles},rest)
      binding.adjust(d,neutral,idle,weight)
      const result=rig(rest,'a',{...options,ground:false})
      finish(result,digits,{ground:false,rest})
      return result
    }
    // Measure support after the toe hinges and skin correctives.
    const {arm,pressure}=binding.support(solve(),feet,digits)
    angles.lowerarm_r=[0,0,arm]
    const result=solve()
    contact.apply(result.positions,pressure)
    return {...result,seated:true,digits,footPressure:contact.pressure}
  }
}

export function seatedExpression(names){
  if(!names)return null
  const indices=Uint32Array.from(request('seated.expression_indices',{names}))
  return (raw,time,length)=>{
    invoke(engine.humanoit_seated_expression,input(Uint32Array,indices),inOut(Float64Array,raw),time,length)
  }
}
