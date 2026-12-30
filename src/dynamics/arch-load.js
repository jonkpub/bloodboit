// Fitted feet use x out, y up, z forward. The arch lab displays Three.js
// transforms; all fitting, moments, stiffness and stops come from Blood.
import {Quaternion,Vector3} from 'three'
import {request} from '../blood.js'

export const linkCount=request('footloads.arch_coordinates')
const vector=({x,y,z})=>new Vector3(x,y,z)

export function footLinks({span,width,height,heads}){
  const model=request('footloads.arch_links',{span,width,height,heads})
  for(const bone of model.bones){
    bone.origin=vector(bone.origin)
    bone.turns=bone.turns.map(({j,axis,ratio})=>[j,vector(axis),ratio])
  }
  for(const tie of model.ties){
    tie.from=vector(tie.from)
    tie.to=vector(tie.to)
  }
  model.pads=model.pads.map(vector)
  model.head=heads??model.head.map(vector)
  model.heel=vector(model.heel)
  return model
}

export const attach=(link,p)=>p.clone().applyQuaternion(link.rotation).add(link.shift)

function evaluate(op,model,loads,firmness,q){
  const {span,width,height}=model
  const bones=model.bones.map(b=>({...b,turns:b.turns.map(([j,axis,ratio])=>({j,axis,ratio}))}))
  const state=request('footloads.'+op,{span,width,height,model:{...model,bones},
    loads:Array.from(loads),firmness,q:q&&Array.from(q)})
  const links={}
  for(const [i,{path,rotation,shift}] of state.links.entries()){
    const {x,y,z,w}=rotation
    links[bones[i].id]={rotation:new Quaternion(x,y,z,w),shift:vector(shift),
      path:path.map(({j,axis,centre})=>({j,axis:vector(axis),centre:vector(centre)}))}
  }
  state.links=links
  state.moment=vector(state.moment)
  for(const key of ['q','torque','tangent'])if(state[key])state[key]=Float64Array.from(state[key])
  return state
}

export function archEnergy(model,loads,firmness,q){
  return evaluate('arch_energy',model,loads,firmness,q)
}

export function solveArch(model,loads,firmness=1){
  if(!Number.isFinite(firmness)||!loads.every(Number.isFinite))
    throw new RangeError('Expected a positive stiffness and five non-negative forces')
  try{return evaluate('arch_solve',model,loads,firmness)}
  catch(error){
    if(error.message==='Invalid engine request: footloads.arch_solve')
      throw new RangeError('Expected a valid arch, positive stiffness and five non-negative forces')
    throw error
  }
}

export function fittedHeads(heads,span){
  if(request('footloads.arch_heads',{heads,span}))return heads
}

export function footAxes(ankle,ball,index){
  const axes=request('footloads.foot_axes',{ankle,ball,index:!!index})
  for(const key of ['out','up','forward'])axes[key]=vector(axes[key])
  return axes
}
