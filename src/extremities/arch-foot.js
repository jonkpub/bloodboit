import {Vector3} from 'three'
import {collect,engine,input,invoke,output} from '../blood.js'
import {toes} from './controls.js'
import {footLinks} from '../dynamics/arch-load.js'

const values=data=>input(Float64Array,data)

// Extract one fitted foot. The lab owns a separate display mesh and never
// writes into the character being edited.
export function archFoot(body,rest,index){
  const joint=name=>body.jointNames.indexOf(name+(index?'_r':'_l'))
  const slots=['foot','ball',...toes.map(t=>t+'_01')].map(joint)
  if(slots[0]<0||slots[1]<0)throw new Error('Arch load needs ankle and ball joints')
  let layout
  try{
    layout=collect(engine.humanoit_bind_arch,Float64Array,Math.max(64,body.anchor.length),
      values(body.anchor),input(Uint32Array,body.triangles),values(rest.positions),values(rest.joints),
      input(Int32Array,slots),+!!index)
  }catch(error){
    if(error instanceof RangeError)throw new Error('No foot surface available',{cause:error})
    throw error
  }
  const [count,size,sign,span,width,height]=layout
  const heads=toes.map((_,i)=>new Vector3().fromArray(layout,6+3*i))
  const model=footLinks({span,width,height,heads})
  for(const [i,pad] of model.pads.entries())pad.y=layout[21+i]
  const triangles=Array.from(layout.subarray(26,26+size))
  const rows=layout.subarray(26+size)
  const transforms=new Float64Array(model.bones.length*7)
  function sample(data){
    const xyz=new Float32Array(count*3)
    invoke(engine.humanoit_deform_arch,values(rows),values(data),sign,output(Float64Array,xyz))
    return xyz
  }
  function deform(links){
    for(const [i,{id}] of model.bones.entries()){
      const {rotation,shift}=links[id]
      rotation.toArray(transforms,i*7)
      shift.toArray(transforms,i*7+4)
    }
    return sample(transforms)
  }
  return {model,restMesh:sample([]),triangles,deform,sign}
}
