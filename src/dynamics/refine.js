// Blood subdivides the welded surface and its independent UV seams. Keep
// the arrays in the host for rendering, preview playback and nail seating.
import {collect,engine,input,inOut,invoke,output} from '../blood.js'

const indices=values=>input(Uint32Array,values)
const values=data=>input(Float64Array,data)

function subdivide(triangles,mask,levels,source=[],welded=[]){
  const size=2+triangles.length*2+source.length
  const data=collect(engine.humanoit_patch_layout,Uint32Array,size,
    levels,indices(triangles),input(Uint8Array,mask),indices(source),indices(welded))
  const end=2+data[0],tail=end+data[1]
  return {index:data.subarray(2,end),parents:data.subarray(end,tail),weld:data.subarray(tail)}
}

export function createPatch(body,levels=2){
  if(levels!==1&&levels!==2)throw new RangeError('Expected one or two subdivision levels')
  const n=body.anchor.length/3
  let last
  return function patch(mask){
    if(mask.length!==n)throw RangeError('Expected one mask value per vertex')
    if(last){
      let i=0
      while(i<n&&last.mask[i]===mask[i])i++
      if(i===n)return last
    }
    // UV subdivision may be requested after the scratch mask was reused.
    mask=mask.slice()
    const {index:triangles,parents}=subdivide(body.triangles,mask,levels)
    const count=n+parents.length/2
    let mapped
    function uvLayout(){
      if(mapped)return mapped
      const source=body.baseIndex
      const uv=subdivide(body.indices,mask,levels,source,triangles)
      return mapped={...uv,base:source.length}
    }
    return last={mask,triangles,parents,base:n,count,uvLayout,
      positions:new Float32Array(3*count),normals:new Float32Array(3*count),
      weights:new Float32Array(count),original:body.triangles,index:triangles}
  }
}

export function reconstruct(patch,p,norm,fade){
  invoke(engine.humanoit_patch_reconstruct,indices(patch.parents),values(p),values(norm),values(fade),
    output(Float64Array,patch.positions),output(Float64Array,patch.normals),output(Float64Array,patch.weights))
}

function topology(faces,adjacency){
  return [indices(adjacency?[]:faces),indices(adjacency?.offsets??[]),indices(adjacency?.neighbors??[])]
}

export function refreshContactNormals({positions,normals},body,mask){
  invoke(engine.humanoit_contact_normals,values(positions),...topology(body.triangles,body.topology),
    inOut(Float64Array,normals),inOut(Uint8Array,mask),+(normals instanceof Float32Array))
  return normals
}

export function finishPatch(patch,frame,body,mask){
  // Decoded caches have no underlying posed normals. Rebuild the entire
  // coarse mesh in that case, otherwise visit only the affected one-ring.
  const {positions,triangles,parents,original,weights,normals}=patch
  invoke(engine.humanoit_patch_finish,values(positions),indices(triangles),indices(parents),
    ...topology(original,mask&&body.topology),inOut(Float64Array,weights),output(Float64Array,normals),
    inOut(Float64Array,frame.normals),inOut(Uint8Array,mask??[]),+(frame.normals instanceof Float32Array))
  frame.positions.set(positions.subarray(0,frame.positions.length))
  frame.refinement=patch
}
