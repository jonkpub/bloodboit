import {request} from '../blood.js'
import {skinGroups} from './parameters.js'

const identity=request('skin.identity')
export const {broad:broadPatterns,fine:finePatterns}=identity
export const porePatterns=identity.pores.map(({name,x,y,z,scale,depth})=>({name,offset:[x,y,z],scale,depth}))
export const accents=identity.accents.map(({id,label,x,y,rx,ry})=>[id,label,x,y,rx,ry])

// Keep the original compact control tuples available to panel extensions.
function tuple({id,label,default:initial,tip,min,max,step,unit,choices}){
  const fields=[id,label,initial,tip,min,max,step,unit,choices]
  const defaults=[0,100,1,'%',undefined]
  while(fields.length>4&&fields.at(-1)===defaults[fields.length-5])fields.pop()
  return fields
}
const groups=skinGroups.filter(g=>g.fidelity)
export const identityGroups=Object.fromEntries(groups.map(g=>[g.name,g.controls.map(tuple)]))
export const identityIds=groups.flatMap(g=>g.controls.map(c=>c.id))
