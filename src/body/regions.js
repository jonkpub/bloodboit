// The masks and nearest landmark indices are computed together in Blood.
// Keep each returned row in editor memory, independent of the WASM heap.
import {engine,invoke,input,output} from '../blood.js'
export {smooth} from '../math/mesh.js'

const regions=['shirt','shorts','torso','arms','legs','head','hands','feet','eyes',
  'mouth','neck','toes','fingers','knees','ankles','shoulders','elbows']
const middle=['crown','chin','nose','upperLip','lowerLip','sternum','navel']
const side=['eyeInner','eyeOuter','eyeUpper','eyeLower','brow','mouth','shoulder',
  'elbow','wrist','knee','ankleInner','ankleOuter','heel','toeBig','toeSecond',
  'toeThird','toeFourth','toeLittle','arch','thumb','index','middle','ring','pinky']

function unpack(buffer){
  const width=buffer.length/regions.length
  return Object.fromEntries(regions.map((key,i)=>[key,buffer.subarray(i*width,(i+1)*width)]))
}

export function makeRegions({base,weights,jointIds,baseIndex}){
  if(base.length%3)throw RangeError('Invalid body surface.')
  const map=new Float32Array(regions.length*(base.length/3))
  const expanded=new Float32Array(regions.length*baseIndex.length)
  invoke(engine.humanoit_body_regions,input(Float32Array,base),input(Float32Array,weights),
    input(Uint8Array,jointIds),input(Uint32Array,baseIndex),
    output(Float32Array,map),output(Float32Array,expanded))
  return {map:unpack(map),regions:unpack(expanded)}
}

export function makeLandmarks(anchor){
  const indices=new Uint32Array(middle.length+2*side.length)
  invoke(engine.humanoit_body_landmarks,input(Float32Array,anchor),output(Uint32Array,indices))
  let i=0
  const take=names=>Object.fromEntries(names.map(name=>[name,indices[i++]]))
  return {...take(middle),left:take(side),right:take(side)}
}
