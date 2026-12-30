import {collect,engine,input,inOut,invoke} from '../blood.js'

const noLoad=[0,0]
const values=a=>input(Float64Array,a)

export function ankleBridge(leg,rest){
  if(!leg?.heel)return
  const {map,basis:b}=leg
  const axes=[...b.ankle,...b.up,...b.front,b.length,b.pitch,leg.heel.depth]
  const plan=collect(engine.humanoit_bind_heel,Float64Array,4+map.length*4,
    input(Uint32Array,map),values(axes),values(rest.positions))
  if(plan.length===1)return
  return frame=>{
    const {space:s}=leg.sample(frame,noLoad)
    invoke(engine.humanoit_heel_bridge,values(plan),
      values([...s.up,...s.front,...s.out,s.pitch,leg.heel.depth]),inOut(Float64Array,frame.positions))
  }
}
