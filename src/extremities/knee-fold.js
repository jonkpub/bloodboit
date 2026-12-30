import {collect,engine,input,inOut,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)

function bind(body,rest,leg,right=false){
  const b=leg?.basis,ids=leg?.ids
  return collect(engine.humanoit_bind_fold,Float64Array,7+Math.ceil(body.anchor.length/3),
    values(body.anchor),input(Uint32Array,body.triangles),values(rest?.positions??[]),values(rest?.joints??[]),
    input(Uint32Array,ids?[ids.calf,ids.thigh,ids.foot]:[]),
    values(b?[...b.front,...b.out,b.length]:[]),+right)
}

export function seatedCrease(body){
  const plan=bind(body)
  return ({positions,kneel})=>{
    invoke(engine.humanoit_fold_frame,values(plan),values([]),kneel.angle,0,+(positions instanceof Float32Array),
      inOut(Float64Array,positions),output(Float32Array,[]))
  }
}

export function kneeFold(body,rest,leg,index){
  const plan=bind(body,rest,leg,index===1)
  return ({positions,joints,kneel,footsie},gain)=>{
    const mode=(positions instanceof Float32Array?1:0)|(kneel?2:0)|(footsie?4:0)
    // Before IK the caller removes this correction from the current frame.
    // The next seek must leave the previous frame's correction intact.
    const delta=new Float32Array(footsie?1:4*plan[1])
    invoke(engine.humanoit_fold_frame,values(plan),values(joints),gain,rest.calfPadding?.[index]??0,mode,
      inOut(Float64Array,positions),output(Float32Array,delta))
    if(delta.length&&delta[0]>=0)return footsie?null:delta
  }
}
