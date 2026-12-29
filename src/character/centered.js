import {engine,input,invoke,output} from '../blood.js'
import {character} from './engine.js'

export function centerPredictor(layer,origin,fit,controls,vertices){
  const reference=new Float64Array(layer.rows)
  invoke(engine.humanoit_character_center,input(Float32Array,origin),input(Float64Array,fit),
    Number(!!vertices),input(Uint32Array,vertices??[]),output(Float64Array,reference))
  layer.reference=reference
  layer.center=controls
}

export function restoreRouting(body,spec){
  const {vertexCount,rawNames,jointNames,originRaw,originMesh,originJoints,unfitMesh,unfitJoints}=body
  if(body.basisOffsets||body.basisIds||body.base||body.jointBase||body.starterMesh||spec.some(x=>x.position))
    throw Error('Conflicting body origins')
  for(const [data,Type] of [[originRaw,Float32Array],[originMesh,Float32Array],[originJoints,Float32Array],
    [unfitMesh,Float64Array],[unfitJoints,Float64Array]]){
    if(!(data instanceof Type)||!data.every(Number.isFinite))throw Error('Invalid body origin')
  }
  const {offsets,ids}=character('routing',{body:{
    vertex_count:vertexCount,raw_names:rawNames,joint_names:jointNames,
    origin_raw:Array.from(originRaw),origin_mesh:Array.from(originMesh),origin_joints:Array.from(originJoints),
    unfit_mesh:Array.from(unfitMesh),unfit_joints:Array.from(unfitJoints),
  },spec:spec.map(({vertices,channels,cols,rows})=>({vertices,channels,cols,rows}))})
  body.basisOffsets=new Uint32Array(offsets)
  body.basisIds=new Uint16Array(ids)
}
