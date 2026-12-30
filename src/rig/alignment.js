// The welded surface and the local face template use different
// reference frames. Match expression displacement at the weighted center of
// each bone, without moving any bind joint or changing the DNA.
import {Vector3,Matrix4} from 'three'
import {engine,input,inOut,output,invoke} from '../blood.js'

function matrixArray(value,label){
  const elements=value?.elements
  if(!elements||elements.length!==16)throw RangeError('Invalid '+label+' matrix.')
  return elements
}
export function fitDisplacements(bones,map,unique,count,space,face,m,skeleton){
  const nb=bones.length
  if(!Number.isInteger(count)||count<0||count>nb)throw RangeError('Invalid bone dimensions.')
  const mapIn=Int32Array.from(map)
  const uniqueIn=Uint32Array.from(unique)
  for(const value of uniqueIn)if(value>=mapIn.length)throw RangeError('Invalid face dimensions.')
  const skinOffsets=Uint32Array.from(face.skinOffsets)
  const head=Float32Array.from(face.head)
  const skinIds=Uint32Array.from(face.skinIds??[])
  const skinWeights=Float32Array.from(face.skinWeights??[])
  const mask=Float32Array.from(face.mask)
  const hasField=Number(face.fieldOffsets!=null)
  const fieldOffsets=Uint32Array.from(face.fieldOffsets??[])
  const fieldIds=Uint32Array.from(face.fieldIds??[])
  const fieldGains=Float32Array.from(face.fieldGains??[])
  const parents=Uint32Array.from(face.parents)
  const spot=Float32Array.from(m.positions)
  const boneWorld=new Float64Array(nb*16)
  for(let i=0;i<nb;i++)boneWorld.set(matrixArray(bones[i].matrixWorld,'bone world'),i*16)
  const root=Float64Array.from(matrixArray(space.root,'space root'))
  const model=Float64Array.from(matrixArray(space.model,'space model'))
  const frame=Float64Array.from(matrixArray(space.frame,'space frame'))
  const worldState=new Float64Array(nb*16)
  const refState=new Float64Array(nb*3)
  const srcState=new Float64Array(nb*3)
  const dwState=new Float64Array(nb)
  const extraState=new Float64Array(nb)
  const correctionState=new Float64Array(nb*3)
  const parentState=new Int32Array(mapIn.length)
  const supportState=new Int32Array(mapIn.length)
  const mapState=new Int32Array(mapIn.length)
  const uniqueState=new Uint32Array(uniqueIn.length)
  const projectState=new Float64Array(9)
  invoke(engine.humanoit_rig_alignment_fit,
    input(Float64Array,boneWorld),input(Int32Array,mapIn),input(Uint32Array,uniqueIn),count,
    input(Float64Array,root),input(Float64Array,model),input(Float64Array,frame),
    input(Uint32Array,skinOffsets),input(Float32Array,head),input(Uint32Array,skinIds),
    input(Float32Array,skinWeights),input(Float32Array,mask),hasField,
    input(Uint32Array,fieldOffsets),input(Uint32Array,fieldIds),input(Float32Array,fieldGains),
    input(Uint32Array,parents),input(Float32Array,spot),
    output(Float64Array,worldState),output(Float64Array,refState),output(Float64Array,srcState),
    output(Float64Array,dwState),output(Float64Array,extraState),output(Float64Array,correctionState),
    output(Int32Array,parentState),output(Int32Array,supportState),output(Int32Array,mapState),
    output(Uint32Array,uniqueState),output(Float64Array,projectState))
  const world=bones.map(()=>new Matrix4())
  const correction=bones.map(()=>new Vector3())
  const worldView=()=>{for(let i=0;i<nb;i++)world[i].fromArray(worldState,i*16)}
  const correctionView=()=>{for(let i=0;i<nb;i++)correction[i].fromArray(correctionState,i*3)}
  const boneXforms=new Float64Array(nb*10)
  const boneInverses=new Float64Array(nb*16)
  const positions=new Float64Array(nb*3)
  const packBones=()=>{
    for(let i=0;i<nb;i++){
      const bone=bones[i],o=i*10,p=bone.position,q=bone.quaternion,s=bone.scale
      boneXforms[o]=p.x;boneXforms[o+1]=p.y;boneXforms[o+2]=p.z
      boneXforms[o+3]=q.x;boneXforms[o+4]=q.y;boneXforms[o+5]=q.z;boneXforms[o+6]=q.w
      boneXforms[o+7]=s.x;boneXforms[o+8]=s.y;boneXforms[o+9]=s.z
      positions[i*3]=p.x;positions[i*3+1]=p.y;positions[i*3+2]=p.z
    }
  }
  const packInverses=()=>{
    if(!skeleton?.boneInverses||skeleton.boneInverses.length<nb)
      throw RangeError('Invalid skeleton bone inverses.')
    for(let i=0;i<nb;i++)boneInverses.set(matrixArray(skeleton.boneInverses[i],'bone inverse'),i*16)
  }
  return function correct(raw,transfer){
    packBones()
    packInverses()
    invoke(engine.humanoit_rig_alignment_update,
      input(Float64Array,refState),input(Float64Array,srcState),input(Float64Array,dwState),
      input(Float64Array,extraState),input(Int32Array,parentState),input(Int32Array,supportState),
      input(Int32Array,mapState),input(Uint32Array,uniqueState),input(Float64Array,projectState),
      count,inOut(Float64Array,worldState),inOut(Float64Array,correctionState),
      input(Float64Array,boneXforms),input(Float64Array,boneInverses))
    if(transfer){
      worldView()
      correctionView()
      transfer(raw,world,correction)
      for(let i=0;i<nb;i++)correction[i].toArray(correctionState,i*3)
      for(let i=0;i<nb;i++)world[i].toArray(worldState,i*16)
      packBones()
    }
    invoke(engine.humanoit_rig_alignment_apply,
      input(Float64Array,worldState),input(Float64Array,correctionState),
      input(Int32Array,parentState),input(Int32Array,mapState),input(Uint32Array,uniqueState),
      inOut(Float64Array,positions))
    for(let i=0;i<uniqueState.length;i++){
      const k=mapState[uniqueState[i]]
      if(k>=0&&k<nb)bones[k].position.set(positions[k*3],positions[k*3+1],positions[k*3+2])
    }
  }
}
