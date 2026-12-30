import {collect,engine,input,invoke,output,request} from '../blood.js'
import {lowerLeg} from './lower-leg.js'
import {inspectorSections} from './lower-leg-fit.js'
import {shinBones,calfPeaks,paths,insertionSteps} from './lower-leg-contours.js'
import {heelAttachment} from './lower-leg-heel.js'

const values=a=>input(Float64Array,a)
const names=request('calf.inspector')

// The host owns the editable profiles and the returned Three.js buffers.
// All rings for a leg share one immutable plan and one frame evaluation.
function structure(layout,resolution,index){
  const {peaks,paths:p}=layout
  const profiles=[shinBones[0][3],shinBones[1][3],p.medial,p.lateral,p.soleus,paths.anterior,paths.outer,p.achilles]
  const data=[peaks.medial,peaks.lateral,peaks.soleus,calfPeaks.anterior,calfPeaks.lateralShin,...profiles.map(rows=>rows.length)]
  for(const rows of profiles)for(const row of rows)data.push(...row)
  if(!Number.isInteger(resolution)||resolution<3||resolution>256)throw RangeError('Invalid calf resolution.')
  const plan=collect(engine.humanoit_bind_inspector,Float64Array,5120,values(data),resolution)
  let n=0
  const parts=names.map(({kind,label,key,layer},i)=>{
    const k=6*i,count=plan[k+2],peak=plan[k+3]
    const size=(plan[k+1]-plan[k]+1)*count+2
    n+=size
    return {kind,label,key,peak:peak<0?undefined:peak,layer:layer||undefined,count,
      positions:new Float32Array(3*size),activation:0,thickness:0}
  })
  const uv=new Float32Array(2*n),faces=new Uint32Array(6*(n-2*parts.length))
  invoke(engine.humanoit_inspector_mesh,values(plan),index,output(Float32Array,uv),output(Uint32Array,faces))
  let u=0,f=0
  for(const part of parts){
    const size=part.positions.length/3
    part.uv=uv.slice(u,u+=2*size)
    part.indices=faces.slice(f,f+=6*(size-2))
  }
  return {parts,plan,positions:new Float32Array(3*n)}
}

// Each fitted inspector and each atlas keep their own cover buffers.
// Blood binds the participating triangles once and projects every pose.
export function coverField(body,levels,index){
  const {triangles,anchor}=body
  const plan=collect(engine.humanoit_bind_leg_cover,Uint32Array,2+triangles.length,
    input(Float64Array,anchor),input(Uint32Array,triangles),index)
  const rows=Array.from(levels),centres=new Float64Array(rows.length*3)
  const hits=new Float32Array(rows.length*48)
  for(const [,row] of rows)row.cover=new Float32Array(48)
  return function solve(p,{ankle,up,length,out,front}){
    for(let i=0;i<rows.length;i++){
      const [j,{section}]=rows[i]
      centres[3*i]=j;centres[3*i+1]=section[0];centres[3*i+2]=section[1]
    }
    invoke(engine.humanoit_leg_cover,input(Uint32Array,plan),input(Float64Array,p),
      input(Float64Array,[...ankle,...out,...up,...front,length]),input(Float64Array,centres),output(Float32Array,hits))
    for(let i=0;i<rows.length;i++)rows[i][1].cover.set(hits.subarray(48*i,48*i+48))
    return hits
  }
}

export function createLowerLegAnatomy(body,side,rest,resolution=48){
  const index=side==='right'?1:0
  const leg=lowerLeg(body,rest,index)
  if(!leg)throw Error('Lower leg anatomy requires a fitted leg with ankle and knee joints.')
  const {section,map}=leg
  const levels=new Map(),sections=inspectorSections(section,insertionSteps)
  for(let j=-insertionSteps;j<=98;j++){
    const k=8*(j+insertionSteps)
    levels.set(j,{section:sections.subarray(k,k+4)})
  }
  const {parts,plan,positions}=structure(leg.layout,resolution,index)
  const heel=heelAttachment(leg)
  if(heel)parts.push(...heel.parts)
  const pose=new Float64Array(heel?17:0)
  const scales=new Float64Array(3*65),report=new Float64Array(5*names.length)
  const solve=coverField(body,levels,index)
  function update(frame){
    const sample=leg.sample(frame,frame.dynamics?.loads??frame.footLoads)
    const {space,delta,support}=sample
    const state=frame.calfMotion?.[index]
    const drive=state?.drive??sample.drive
    const fibres=leg.fibres.update(drive,state?.glide)
    const {out,front,ankle,up,length}=space
    const cover=solve(leg.envelope(frame,space),space)
    const {gastro=0,soleus=0,achilles=0,anterior=0,lateral=0}=drive
    const forces=[gastro,soleus,achilles,anterior,lateral,drive.medial??gastro,drive.lateralHead??gastro,
      state?.fullness??0,delta.medial,delta.lateral]
    let k=0
    for(const fibre of fibres)for(const row of fibre.rows)scales[k++]=row.scale
    if(heel){
      for(const part of heel.parts){
        part.activation=part.pressure=0
        part.thickness=part.ground=Infinity
      }
      heel.update(frame,space,pose)
    }
    invoke(engine.humanoit_inspector_frame,values(plan),values(sections),values([...ankle,...out,...up,...front,length]),
      values(forces),values(scales),input(Float32Array,cover),values(pose),+!!frame.kneel,
      output(Float32Array,positions),output(Float64Array,report))
    let at=0
    for(let i=0;i<names.length;i++){
      const part=parts[i],j=5*i
      part.positions.set(positions.subarray(at,at+=part.positions.length))
      part.activation=report[j]
      part.thickness=report[j+1]
      part.ground=report[j+2]
      part.pressure=report[j+3]
      if(part.key==='achilles'&&part.kind==='tendon')part.support=support
      if(part.key==='gastro')part.excursion=report[j+4]
    }
  }
  return {map,parts,update,current:leg.current,skinLift:leg.skinLift}
}
