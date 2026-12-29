import {predict} from '../character/student.js'
import {engine,input,invoke,output} from '../blood.js'
import {direct,readComponent} from '../character/direct.js'
import {readRuntime} from '../epic/package-reader.js'
// Shape-dependent skinning weights for the full 54,412-vertex body. Load the
// extra coefficient table once and share it between independent pose instances.
import {gunzipSync} from 'fflate'

export async function loadPoseSkin({bytes,onProgress=()=>{},signal}={}){
  onProgress(0)
  if(direct){
    const data=await readComponent('skinning',signal)
    onProgress(1)
    return data
  }
  const raw=bytes?new Uint8Array(bytes.buffer??bytes,bytes.byteOffset??0,bytes.byteLength):
    await readRuntime('posing/skin-v1.bin',{signal})
  onProgress(.72)
  const buffer=globalThis.DecompressionStream
    ?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    :gunzipSync(raw).buffer
  const [id,vertices,bones,entries]=new Uint32Array(buffer,0,4)
  if(id!==0x314e4b53||vertices!==54412||bones!==342||entries!==243038||
     16+4*(vertices+1)+66*entries!==buffer.byteLength)throw Error('Invalid skin model')
  const offsets=new Uint32Array(buffer,16,vertices+1)
  const jointIds=new Uint16Array(buffer,16+offsets.byteLength,entries)
  const coefficients=new Float32Array(buffer,16+offsets.byteLength+jointIds.byteLength,16*entries)
  onProgress(1)
  return {offsets,jointIds,coefficients}
}

export function skinForShape(data){
  const fallback={offsets:data.offsets,jointIds:data.jointIds,weights:data.weights}
  const cache=new Float32Array(15).fill(NaN),neutral=new Float32Array(15)
  let previous=null,offsets,ids,weights,result,prediction,controls
  return function update(globals,active=true){
    const table=data.poseSkin
    if(!table||!active)return fallback
    globals=globals??neutral
    if(globals.length!==15)throw new RangeError('Expected 15 global body coordinates')
    let changed=previous!==table
    for(let k=0;k<15&&!changed;k++)changed=cache[k]!==globals[k]
    if(!changed)return result
    const {offsets:starts,jointIds,coefficients,predictor}=table
    if(predictor){
      if(prediction?.length!==jointIds.length)prediction=new Float64Array(jointIds.length)
      controls??=new Float64Array(16)
      controls[0]=1
      controls.set(globals,1)
      predict(predictor,controls,prediction)
    }
    // Compact the strongest influences, normalize and calibrate a whole
    // surface in one call. Commit the cache key only after a successful fit.
    const size=Math.max(starts.length-1,jointIds.length)
    if(offsets?.length!==starts.length)offsets=new Uint32Array(starts.length)
    if(ids?.length!==size){
      ids=new Uint16Array(size)
      weights=new Float32Array(size)
    }
    invoke(engine.humanoit_character_skin,input(Uint32Array,starts),input(Uint16Array,jointIds),
      input(Float32Array,predictor?[]:coefficients),input(Float64Array,predictor?prediction:[]),
      input(Float64Array,globals),input(Uint32Array,data.offsets??[]),input(Uint16Array,data.jointIds??[]),
      input(Float32Array,data.skinBalance?data.originMesh:[]),input(Float32Array,data.skinBalance?data.originJoints:[]),
      output(Uint32Array,offsets),output(Uint16Array,ids),output(Float32Array,weights))
    previous=table
    cache.set(globals)
    const end=offsets.at(-1)
    result={offsets,jointIds:ids.subarray(0,end),weights:weights.subarray(0,end)}
    return result
  }
}
