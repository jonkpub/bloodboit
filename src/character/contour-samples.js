import {Vector3} from 'three'
import {engine,input,output} from '../blood.js'
import {checked} from './engine.js'

const failures=[null,'Invalid facial contour samples','Invalid facial contour fraction','Invalid facial contour landmark']
function evaluate(indices,arc,positions){
  if(arc!==undefined&&!Array.isArray(arc))throw Error(failures[1])
  const values=new Float64Array(positions?3*indices.length:0)
  checked(engine.humanoit_character_contour,failures,input(Float64Array,indices),Number(arc!==undefined),
    input(Float64Array,arc??[]),Number(positions!==undefined),input(Float64Array,positions??[]),output(Float64Array,values))
  return values
}
export function checkContourArc(indices,arc){
  if(arc!==undefined)evaluate(indices,arc)
}
export function contourSamples({indices,arc},positions){
  const values=evaluate(indices,arc,positions)
  return Array.from({length:indices.length},(_,i)=>new Vector3().fromArray(values,3*i))
}
