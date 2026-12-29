// Browser and Companion bindings. See blood/math/normals.blood for the algorithms.
import {engine,input,output,inOut,invoke} from '../blood.js'

export const clamp=engine.humanoit_clamp
export const smooth=engine.humanoit_smooth

export function normals(positions,triangles,out=new Float32Array(positions.length)){
  invoke(engine.humanoit_normals,input(Float64Array,positions),input(Uint32Array,triangles),
    output(Float64Array,out),Number(out instanceof Float32Array))
  return out
}

export function patchNormals(positions,triangles,offsets,out){
  invoke(engine.humanoit_patch_normals,input(Float64Array,positions),input(Uint32Array,triangles),
    input(Uint32Array,offsets),inOut(Float64Array,out),Number(out instanceof Float32Array))
  return out
}

export function expand(src,map,out=new Float32Array(map.length*3)){
  invoke(engine.humanoit_expand,input(Float64Array,src),input(Uint32Array,map),
    output(Float64Array,out,map.length*3))
  return out
}

export function extent(pos,axis=1){
  const range=[0,0]
  invoke(engine.humanoit_extent,input(Float64Array,pos),axis,output(Float64Array,range))
  return range
}

export function topology(n,triangles){
  const offsets=new Uint32Array(n+1),neighbors=new Uint32Array(triangles.length*2)
  invoke(engine.humanoit_topology,input(Uint32Array,triangles),output(Uint32Array,offsets),
    output(Uint32Array,neighbors))
  return {offsets,neighbors}
}

export function applySkin4({jointIds,weights,offsets,baseIndex}){
  const skinIndices=new Uint16Array(4*baseIndex.length),skinWeights=new Float32Array(skinIndices.length)
  invoke(engine.humanoit_skin4,input(Uint32Array,jointIds),input(Float64Array,weights),
    input(Uint32Array,offsets),input(Uint32Array,baseIndex),
    output(Uint16Array,skinIndices),output(Float32Array,skinWeights))
  return {skinIndices,skinWeights}
}
