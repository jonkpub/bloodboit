import {engine,input,inOut,invoke,output} from '../blood.js'
import {lowerLegControls} from './foot-response.js'

const values=a=>input(Float64Array,a)
const number=x=>Number.isFinite(x)?x:0
const buffers=new WeakMap()

export function legControls(digits,side,kneel=false){
  const local=digits?.[side]
  const data=lowerLegControls.map(({id})=>number(local?.[id]??digits?.[id]))
  data.push(number(local?.calfStiffness??digits?.calfStiffness))
  const out=new Float64Array(9)
  invoke(engine.humanoit_leg_controls,values(data),+!!kneel,output(Float64Array,out))
  return out
}

export function legPolicy(motion,previous,response){
  const flags=(motion?.undo?1:0)+(Number.isFinite(motion?.time)?2:0)+(motion?.replay?4:0)+(previous?8:0)
  return engine.humanoit_leg_policy(flags,response)
}

// Keep callbacks and their point records live. The intermediate array
// is reused by lift, envelope and displacement on this exact binding.
function buffer(points,n){
  let b=buffers.get(points)
  if(!b||b.length<points.length*n){
    b=new Float64Array(points.length*Math.max(n,12))
    buffers.set(points,b)
  }
  return b.subarray(0,points.length*n)
}

export function legMask({points,transmission},gain,mask){
  const data=buffer(points,2)
  let k=0
  for(const p of points){data[k++]=p.k;data[k++]=p.fade}
  invoke(engine.humanoit_leg_mask,values(data),gain,transmission,inOut(Float32Array,mask))
}

export function legEnvelope(points,space,basis,inside){
  const data=buffer(points,4)
  let k=0
  for(const p of points){
    data[k++]=p.k;data[k++]=p.padX;data[k++]=p.padZ;data[k++]=p.belly
  }
  invoke(engine.humanoit_leg_envelope,values(data),values([...space.out,...space.front,space.flexion-basis.flexion]),
    inOut(Float32Array,inside))
}

export function legLift(points,indices,dest,gain,fullness,solid){
  const scratch=buffer(points,8),data=scratch.subarray(0,points.length*7)
  const local=scratch.subarray(data.length),peak=new Float64Array(1)
  let k=0
  for(const p of points){
    data[k++]=indices[p.k/3]??-1
    data[k++]=p.lift;data[k++]=p.fill;data[k++]=p.a;data[k++]=p.b
    data[k++]=solid?p.dx:0;data[k++]=solid?p.dz:0
  }
  invoke(engine.humanoit_leg_lift,values(data),gain,fullness,+!!solid,dest.length,
    output(Float64Array,local),output(Float64Array,peak))
  for(let i=0;i<local.length;i++){
    const j=data[7*i]
    if(j>=0)dest[j]=local[i]
  }
  return {peak:peak[0],gain}
}

export function displaceLeg(leg,space,state,response,amount,scale,positions){
  const {points,transmission}=leg
  const scratch=buffer(points,12),data=scratch.subarray(0,points.length*9)
  const local=scratch.subarray(data.length)
  let k=0,j=0
  for(const p of points){
    data[k++]=p.k;data[k++]=p.a;data[k++]=p.b
    data[k++]=p.belly;data[k++]=p.fill;data[k++]=p.lift
    data[k++]=p.weights[0];data[k++]=p.weights[1];data[k++]=p.weights[2]
    local[j++]=positions[p.k];local[j++]=positions[p.k+1];local[j++]=positions[p.k+2]
  }
  const frame=[...space.out,...space.front,...space.up,response,state?.glide??0,state?.fullness??0,
    scale*.01*amount[0],scale*.01*amount[1],scale*.01*amount[2],transmission]
  invoke(engine.humanoit_leg_displace,values(data),values(frame),positions.length,inOut(Float64Array,local))
  j=0
  for(let i=0;i<data.length;i+=9){
    const at=data[i]
    positions[at]=local[j++];positions[at+1]=local[j++];positions[at+2]=local[j++]
  }
}

export function undoLeg(frame,scratch){
  const folds=frame.kneeFold??[]
  if(!folds.length){scratch.set(frame.positions);return}
  const data=new Float64Array(folds.reduce((n,d)=>n+d.length,0))
  let at=0
  for(let i=folds.length-1;i>=0;i--){
    if(folds[i].length%4)throw RangeError('Incomplete knee correction')
    data.set(folds[i],at)
    at+=folds[i].length
  }
  invoke(engine.humanoit_undo_leg,values(frame.positions),values(data),+(scratch instanceof Float32Array),
    output(Float64Array,scratch))
}
