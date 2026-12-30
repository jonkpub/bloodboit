import {engine,input,invoke,output} from '../blood.js'

// A fitted patch retains its original triangle partition. Gather its
// current corners into a small reusable buffer for translated queries.
export function gapPatch(vertices,indices){
  if(!indices.length)return null
  const corners=new Uint32Array(indices.length)
  const patch=new Float64Array(indices.length*3)
  let size
  return positions=>{
    if(size==null){
      invoke(engine.humanoit_gap_order,input(Float64Array,positions),input(Uint32Array,vertices),
        input(Uint32Array,indices),output(Uint32Array,corners))
      size=positions.length
    }
    if(positions.length!==size)throw RangeError('Gap patch belongs to a different mesh.')
    let i=0
    for(const k of corners){
      patch[i++]=positions[k]
      patch[i++]=positions[k+1]
      patch[i++]=positions[k+2]
    }
    return patch
  }
}

export function skinGap(left,right,axis,step){
  const out=new Float64Array(2)
  invoke(engine.humanoit_skin_gap,input(Float64Array,left),input(Float64Array,right),
    input(Float64Array,[axis.x,axis.y,axis.z]),step,output(Float64Array,out))
  return {distance:out[0],slope:out[1]}
}
