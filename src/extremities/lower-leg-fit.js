import {Quaternion,Vector3} from 'three'
import {collect,engine,input,invoke,output} from '../blood.js'
import {calfLayout,contourFields,contourInput} from './lower-leg-contours.js'

const values=a=>input(Float64Array,a)
const indices=a=>input(Uint32Array,a)

function axes({joints,rotations},ids,index,bind){
  const samples=[]
  for(const i of [ids.thigh,ids.calf,ids.foot,ids.ball])samples.push(joints[3*i],joints[3*i+1],joints[3*i+2])
  const q=rotations&&new Quaternion().fromArray(rotations,4*ids.calf)
  if(q){
    samples.push(...q)
    if(bind?.q)samples.push(...bind.q,...bind.front)
  }
  const data=new Float64Array(21)
  invoke(engine.humanoit_fitted_leg_axes,values(samples),index,output(Float64Array,data))
  const vector=k=>new Vector3().fromArray(data,k)
  const space={hip:vector(0),ankle:vector(3),knee:vector(6),up:vector(9),front:vector(12),out:vector(15),
    length:data[18],q,pitch:data[19],flexion:data[20]}
  return {space,data}
}

const profiles=new WeakMap()

// Read the latest authored skeleton while retaining the original
// fitted core. A replaced sampler may supply its own sections.
export function inspectorSections(section,steps){
  const rows=new Float64Array(8*(99+steps)),read=profiles.get(section)
  if(read){
    const {core,rigid}=read()
    invoke(engine.humanoit_inspector_sections,values(core),values(rigid),output(Float64Array,rows))
  }else{
    for(let j=-steps;j<=98;j++){
      const core=section(Math.max(0,j)/100)
      const k=8*(j+steps)
      rows.set(core,k)
      rows.set(j<0?core:section(j/100,true),k+4)
    }
  }
  return rows
}

// Keep the local rest sections and the surface point objects stable
// for the lifetime of this binding. Read the rigid section overrides
// from the current rest pose, including edits made in place.
export function fitLeg(body,rest,index){
  const ids={}
  for(const key of ['thigh','calf','foot','ball']){
    ids[key]=body.jointNames.indexOf(key+(index?'_r':'_l'))
    if(ids[key]<0)return
  }
  const {space:basis,data:frame}=axes(rest,ids,index)
  const layout=calfLayout(rest.calfOffsets?.[index])
  const padded=rest.calfPadding?.[index]&&rest.calfCore
  const core=padded||rest.positions
  const data=collect(engine.humanoit_bind_leg,Float64Array,Math.min(300000,128+4*body.anchor.length),
    values(body.anchor),indices(body.triangles),values(core),values(padded?rest.positions:[]),
    values(frame),contourInput(layout),index)
  if(data[0]===-1)return
  const [rows,count,nWatch,nPoints,area,floor,heel,forefoot]=data
  let at=8
  function take(n){const start=at;at+=n;return data.slice(start,at)}
  const sections=take(4*rows),map=Array.from(take(count)),region=take(nWatch)
  const plantar=Uint32Array.from(take(floor+heel+forefoot))
  const heights=new Float64Array(floor),rear=new Float64Array(heel*2),front=new Float64Array(forefoot*2)
  function pairs(dest,start,positions,pressure){
    for(let k=0;k<dest.length;k+=2){
      const j=plantar[start++]
      dest[k]=positions[3*j+1]
      dest[k+1]=pressure[j]??0
    }
  }
  const points=new Array(nPoints)
  for(let i=0;i<nPoints;i++,at+=40){
    const [k,t,a,b,w0,w1,w2,size,fade,margin,belly,nx,ny,nz,flux,fill,balance,x,z,lift]=data.subarray(at,at+20)
    points[i]={k,t,a,b,weights:[w0,w1,w2],activeModes:contourFields(data,at+20),
      size,fade,margin,belly,nx,ny,nz,flux,fill,mark:0,lift,padX:padded?x:undefined,padZ:padded?z:undefined,balance}
  }
  function section(t,rigid=false){
    const override=rigid&&rest.calfSkeleton?.[index]
    const out=new Array(4)
    invoke(engine.humanoit_fitted_leg_section,values(override?override.flat():sections),t,output(Float64Array,out))
    return out
  }
  profiles.set(section,()=>({core:sections,rigid:rest.calfSkeleton?.[index]?.flat()??[]}))
  function contact(frame,loads,pressure){
    const {space}=axes(frame,ids,index,basis)
    const value=loads?.[index],explicit=Number.isFinite(value)
    const flags=(frame.seated?1:0)+(explicit?2:0)+(pressure?4:0)
    const out=new Float64Array(4)
    const p=frame.positions
    if(!explicit)for(let k=0;k<floor;k++)heights[k]=p[3*plantar[k]+1]
    if(pressure){
      pairs(rear,floor,p,pressure)
      pairs(front,floor+heel,p,pressure)
    }
    invoke(engine.humanoit_leg_support,values(explicit?[]:heights),values(pressure?rear:[]),values(pressure?front:[]),
      flags,explicit?value:0,output(Float64Array,out))
    return {space,load:out[0],support:out[1]?{heel:out[2],forefoot:out[3]}:undefined}
  }
  function supportFrame(frame,loads){
    const {space,load}=contact(frame,loads)
    return {space,load}
  }
  return {ids,basis,layout,padded,core,map,points,area,section,contact,supportFrame,region,sections}
}
