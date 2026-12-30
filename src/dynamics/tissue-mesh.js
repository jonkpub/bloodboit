import {collect,engine,input,inOut,invoke,output} from '../blood.js'
import {packCage} from './calf-fit.js'
import {contactInput,readContact} from './calf-contact.js'

const bindings=new WeakMap()
export function tissueInput(mesh){
  const data=bindings.get(mesh)
  if(!data)throw RangeError('Unbound tissue mesh')
  return data
}

const values=a=>input(Float64Array,a)
const update=a=>inOut(Float64Array,a)

export function determinant(p,a,b,c,d){
  return engine.humanoit_cell_volume(p[a],p[a+1],p[a+2],p[b],p[b+1],p[b+2],
    p[c],p[c+1],p[c+2],p[d],p[d+1],p[d+2])
}

export function tissueElement(p,{ids,cover,glide,braced},g){
  const flags=(cover?1:0)+(glide?2:0)+(braced?4:0)
  const data=new Float64Array(19)
  invoke(engine.humanoit_fitted_element,values(p),input(Uint32Array,ids),flags,update(g??[]),output(Float64Array,data))
  if(!data[0])return
  const [a,b,c,d]=ids.map(i=>3*i)
  const [,rest,k,restBulk,size,mass,shear]=data
  const grad=Array.from({length:4},(_,i)=>Array.from(data.subarray(7+3*i,10+3*i)))
  return {t:{a,b,c,d,rest,k,restBulk,grad},size,mass,shear}
}

export function membrane(a,b){
  return engine.humanoit_cell_sheet(+(a.ring===b.ring),+!!a.skin,+!!a.fascia)
}

// Keep the immutable topology and changing material in separate slices.
// The optimizer receives an explicit history and returns owned arrays.
export function tissueMesh(nodes,cells){
  const cage=packCage({nodes,cells})
  let packet
  try{
    packet=collect(engine.humanoit_bind_tissue,Float64Array,4+9*nodes.length+40*cells.length,values(cage))
  }catch(cause){
    throw RangeError('Degenerate reference cell',{cause})
  }
  const [n,cellCount,edges]=packet
  const split=packet.length-2*cellCount-edges
  const plan=packet.subarray(0,split),state=packet.subarray(split),rest=packet.subarray(4,4+n)
  function prepare(strain,activation,stiffness,diagonal){
    invoke(engine.humanoit_prepare_tissue,values(plan),values(strain),values(activation),stiffness,
      update(state),update(diagonal??[]))
  }
  const energy=new Float64Array(1)
  function internal(positions,gradient){
    invoke(engine.humanoit_internal_tissue,values(plan),values(state),values(positions),
      update(gradient),output(Float64Array,energy))
    return energy[0]
  }
  function solve({strain,activation,stiffness,contact,previous,dt=0,iterations,refine=false,acceleration}){
    const {samples,controls:obstacles,size}=contactInput(contact)
    const result=new Float64Array(6+3*n+size)
    const pins=Uint8Array.from(nodes,v=>v.fixed?1:0)
    const prior=new Float64Array(previous?2*n:0)
    if(previous){
      if(previous.displacement.length!==n||previous.velocity.length!==n)throw RangeError('Invalid tissue history')
      prior.set(previous.displacement)
      prior.set(previous.velocity,n)
    }
    const controls=[stiffness,dt,iterations,...acceleration]
    if(refine)controls.push(1)
    invoke(engine.humanoit_fitted_tissue,values(plan),input(Uint8Array,pins),
      values(controls),values(strain),values(activation),values(prior),
      values(samples),values(obstacles),update(state),output(Float64Array,result))
    const [steps,residual,minJ,maxJ,volume,energy]=result
    const displacement=result.slice(6,6+n),velocity=result.slice(6+n,6+2*n)
    const positions=result.slice(6+2*n,6+3*n)
    const report=readContact(result.subarray(6+3*n))
    return {displacement,velocity,positions,contact:report,steps,residual,minJ,maxJ,volume,energy}
  }
  const mesh={solve,rest,cellCount,prepare,internal}
  bindings.set(mesh,{plan,state})
  return mesh
}
