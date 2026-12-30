import {collect,engine,input} from '../blood.js'

// The lab can edit geometry, fixed nodes and regional weights after
// construction. Read the current records at each explicit fit.
export function packCage({nodes,cells,sides=0,rows=0,rings=0}){
  const groups=nodes[0]?.weights?.length??0
  if(groups>8||nodes.length>40000||cells.length>200000)throw RangeError('Invalid calf dimensions')
  const data=new Float64Array(6+nodes.length*(5+groups)+5*cells.length)
  data.set([sides,rows,rings,nodes.length,cells.length,groups])
  let k=6
  for(const {position,ring,skin,fascia,fixed,weights=[]} of nodes){
    if(position.length!==3||weights.length!==groups)throw RangeError('Invalid cage node')
    data.set(position,k)
    data[k+3]=ring??0
    data[k+4]=(skin?1:0)+(fascia?2:0)+(fixed?4:0)
    data.set(weights,k+5)
    k+=5+groups
  }
  for(const {ids,cover,glide,braced} of cells){
    if(ids.length!==4)throw RangeError('Invalid tetrahedron')
    data.set(ids,k)
    data[k+4]=(cover?1:0)+(glide?2:0)+(braced?4:0)
    k+=5
  }
  return data
}

export function fitCage(cage,kind){
  const packed=packCage(cage),groups=packed[5]
  const {nodes,cells,sides,rings}=cage,count=nodes.length
  const estimate=kind===0?3*count*(3*(sides+4)*(rings-1)+1):34*3*count+15000
  const capacity=3+4*count+(15+groups)*cells.length+Math.min(estimate,8000000)
  const data=collect(engine.humanoit_fitted_basis,Float64Array,capacity,input(Float64Array,packed),kind)
  if(data[0]===-1)return
  const [n,width,dofs]=data
  let k=3
  const take=size=>data.slice(k,k+=size)
  const free=Int32Array.from(take(count))
  const rest=kind===2?undefined:take(3*count)
  let fit
  if(!kind)fit={rest,n,k:take(n*width),width,mass:take(n/3),free}
  else{
    const modes=Array.from({length:n},()=>take(dofs))
    if(kind===2)fit={n,free,modes}
    else{
      const M=take(n*n),B=take(3*n),passive=take(n*n)
      const activation=Array.from({length:8},()=>take(n*n))
      const loads=Array.from({length:8},()=>take(9*n))
      fit={n,M,B,passive,activation,loads,free,rest,modes}
    }
  }
  if(k+(15+groups)*cells.length!==data.length)throw RangeError('Truncated fitted cage')
  for(const cell of cells){
    cell.grad=Array.from({length:4},()=>[data[k++],data[k++],data[k++]])
    cell.volume=data[k++]
    cell.bulk=data[k++]
    cell.shear=data[k++]
    cell.active=take(groups)
  }
  return fit
}

export function packModes({n,modes,free,rest},bind=false){
  const dofs=modes[0]?.length,count=free.length
  if(!n||modes.length!==n||n>64||count>40000||dofs>3*count||bind&&rest?.length!==3*count)
    throw RangeError('Invalid calf modes')
  const data=new Float64Array(4+count+(bind?3*count:0)+n*dofs)
  data.set([n,dofs,count,+bind])
  data.set(free,4)
  let k=4+count
  if(bind){data.set(rest,k);k+=rest.length}
  for(const mode of modes){
    if(mode.length!==dofs)throw RangeError('Invalid calf mode length')
    data.set(mode,k)
    k+=dofs
  }
  return data
}
