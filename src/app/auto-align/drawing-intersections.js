import {engine,input,invoke} from '../../blood.js'

// Only callbacks need a selection buffer. Blood applies the hand bounds
// directly for the common case and tests all selected pairs in posed space.
function crossed(triangles,anchor,positions,selection){
  let result
  invoke((...args)=>{
    result=engine.humanoit_fit_crossed(...args)
    return true
  },input(Uint32Array,triangles),input(Float64Array,anchor),
    input(Float64Array,positions),input(Uint8Array,selection))
  return !!result
}

export function crossedFaces({triangles,anchor},positions,include){
  const selection=new Uint8Array(triangles.length/3)
  for(let i=0;i<selection.length;i++)selection[i]=+!!include(anchor,3*triangles[3*i])
  return crossed(triangles,[],positions,selection)
}

export function crossedFingers({triangles,anchor},positions){
  return crossed(triangles,anchor,positions,[])
}
