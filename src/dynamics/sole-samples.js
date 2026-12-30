// Fit the material-space support cells once. Keep the calling editor's
// frame arrays and return a fresh set of contact records per sample.
import {collect,engine,input,invoke,output,request} from '../blood.js'

const pads=request('footloads.sole_names')
const values=a=>input(Float64Array,a)
const rotation=(frame,foot)=>frame.rotations?.slice(4*foot,4*foot+4)??[]

export function footAxis(rest,leg,index){
  const {foot,ball}=leg.ids
  const side=leg.basis.out.toArray(),bind=rotation(rest,foot)
  return frame=>{
    const pose=rotation(frame,foot)
    const joints=bind.length&&pose.length?[]:[
      ...frame.joints.slice(3*foot,3*foot+3),...frame.joints.slice(3*ball,3*ball+3)]
    const axis=new Array(3)
    invoke(engine.humanoit_fitted_axis,values(side),+!!index,values(bind),values(pose),
      values(joints),output(Float64Array,axis))
    return axis
  }
}

export function fitSole({anchor,triangles,jointNames},rest,leg,index){
  const {foot,ball}=leg.ids
  const meta=new TextEncoder().encode(JSON.stringify({foot,ball,right:!!index,names:jointNames??[]}))
  const plan=collect(engine.humanoit_bind_sole,Float64Array,15+2*leg.map.length,
    input(Uint8Array,meta),values(anchor),input(Uint32Array,triangles),input(Uint32Array,leg.map),
    values(rest.positions),values(rest.joints))
  const axis=footAxis(rest,leg,index),out=new Float64Array(2+5*pads.length)
  return frame=>{
    invoke(engine.humanoit_fitted_sole,values(plan),values(frame.positions),output(Float64Array,out))
    const patches=[]
    for(let i=0,k=2;i<out[1];i++,k+=5){
      const id=out[k]
      patches.push({id,name:pads[id],y:out[k+1],k:out[k+2],x:out[k+3],z:out[k+4]})
    }
    return {patches,floor:out[0],axis:axis(frame)}
  }
}
