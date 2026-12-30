import {Vector3} from 'three'
import {collect,engine,input,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)
const axes=s=>[...s.ankle,...s.out,...s.up,...s.front,s.length]
const rotation=(q,i)=>[q[4*i],q[4*i+1],q[4*i+2],q[4*i+3]]
const bindings=new WeakMap()

// Share the fitted posterior pole between surface excursion and the
// anatomical parts. Only the latter need the two polygonal landmarks.
export function bindHeel(basis,map,section,ids,rest){
  const initial=axes(basis),size=new Float64Array(3)
  invoke(engine.humanoit_heel_dimensions,values(initial),input(Uint32Array,map),
    values(rest.positions),output(Float64Array,size))
  if(!size[0])return
  const [,depth,height]=size,[x,,width]=section(0,true)
  const data=[...initial,depth,height,x,width]
  const bind=rest.rotations&&rotation(rest.rotations,ids.foot)
  function local(xOffset,y,z){
    const dataOut=new Float64Array(3)
    invoke(engine.humanoit_heel_local,values(data),xOffset,y,z,output(Float64Array,dataOut))
    return new Vector3().fromArray(dataOut)
  }
  function pose(frame,space,state){
    const turns=frame.rotations&&bind?[...bind,...rotation(frame.rotations,ids.foot)]:[]
    invoke(engine.humanoit_pose_heel,values(data),values([...space.ankle,...space.up]),values(turns),
      output(Float64Array,state))
  }
  const scratch=new Float64Array(16)
  function locate(frame,space,target,rot){
    pose(frame,space,scratch)
    rot.fromArray(scratch,3)
    return target.fromArray(scratch)
  }
  const heel={depth,local,locate}
  bindings.set(heel,{data,pose})
  return heel
}

export function calfExcursion(rest,{basis,sections,ids},heel){
  function joints(frame,space){
    return [...space.knee,...rotation(frame.rotations,ids.thigh),...rotation(frame.rotations,ids.foot)]
  }
  const plan=new Float64Array(heel&&rest.rotations?22:0)
  if(plan.length)invoke(engine.humanoit_bind_excursion,values(bindings.get(heel).data),values(sections),
    values(joints(rest,basis)),output(Float64Array,plan))
  const out=new Float64Array(4)
  return (frame,space,drive,impact)=>{
    const current=plan.length&&frame.rotations?joints(frame,space):[]
    invoke(engine.humanoit_leg_excursion,values(plan),values(axes(space)),values(current),
      drive.gastro,Number.isFinite(impact)?impact:0,output(Float64Array,out))
    drive.slide=out[2]
    return {delta:{medial:out[0],lateral:out[1]},impact:out[3]}
  }
}

export function heelAttachment({heel}){
  if(!heel)return
  const {data,pose}=bindings.get(heel)
  const mesh=collect(engine.humanoit_heel_mesh,Float64Array,12288,values(data))
  const [vertexSize,indexSize]=mesh
  let k=2
  function bone(label){
    const bind=Float32Array.from(mesh.subarray(k,k+vertexSize))
    k+=vertexSize
    const indices=Uint32Array.from(mesh.subarray(k,k+indexSize))
    k+=indexSize
    return {bind,part:{kind:'bone',label,positions:bind.slice(),indices}}
  }
  const bones=[bone('Talus · ankle landmark'),bone('Calcaneus · heel landmark')]
  const state=new Float64Array(16),insertion=new Vector3()
  const ground=new Float64Array(1),point=new Float64Array(3)
  function update(frame,space,attachment){
    pose(frame,space,state)
    if(attachment){attachment.set(state);attachment[16]=heel.depth}
    insertion.fromArray(state)
    const transform=[...space.ankle,...state.subarray(3,7)]
    for(const {bind,part} of bones){
      invoke(engine.humanoit_move_heel,input(Float32Array,bind),values(transform),
        output(Float32Array,part.positions),output(Float64Array,ground))
      part.ground=Math.min(part.ground,ground[0])
    }
  }
  function attach(target,ankleRing,offset,t,x,z){
    const start=[ankleRing[offset],ankleRing[offset+1],ankleRing[offset+2]]
    invoke(engine.humanoit_heel_attachment,values(state),values(start),heel.depth,t,x,z,output(Float64Array,point))
    return target.fromArray(point)
  }
  return {parts:bones.map(b=>b.part),update,attach,insertion}
}
