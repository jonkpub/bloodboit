import {engine,input,inOut,invoke,output} from '../blood.js'
import {checked} from './engine.js'

export function balanceSkinRow(mesh,joints,vertex,ids,weights,start,end){
  const delta=new Float64Array(1)
  invoke(engine.humanoit_character_skin_row,input(Float32Array,mesh),input(Float32Array,joints),
    vertex,input(Uint16Array,ids),inOut(Float32Array,weights),start,end,output(Float64Array,delta))
  return delta[0]
}

const failures=[null,'Invalid bind dimensions','Invalid skin span','Invalid skin influence',
  'Unnormalized bind','Skin influence ordering changed','Skin influence sum changed']

export function balanceBind({originMesh,originJoints,vertexCount,offsets,jointIds,weights}){
  if(!Number.isSafeInteger(vertexCount)||originMesh.length!==3*vertexCount||!(weights instanceof Float32Array))
    throw Error(failures[1])
  const fitted=new Float32Array(weights.length),stats=new Float64Array(3)
  checked(engine.humanoit_character_balance,failures,input(Float32Array,originMesh),
    input(Float32Array,originJoints),input(Uint32Array,offsets),input(Uint16Array,jointIds),
    input(Float32Array,weights),output(Float32Array,fitted),output(Float64Array,stats))
  const [rigid,changed,peak]=stats
  return {fitted,summary:{rigid,changed,peak}}
}
