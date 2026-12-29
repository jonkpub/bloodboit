import {engine,withHeap} from '../blood.js'
import {lipSeam} from './seam.js'
import {lipRims} from '../head/lip-shape.js'
import {customFaceCurves} from '../conform/custom/curves.js'

const EMPTY_F64=new Float64Array(0)
const EMPTY_F32=new Float32Array(0)
const messages={
  [-1]:'Mark both corners and the four lip curves.',
  [-2]:'Mark a wider mouth or use a closer crop.',
  [-3]:'Check the order and spacing of the lip curves.',
  [-4]:'Lip alignment requires the fitting package.'
}
const projectionError=status=>Error(messages[status]??'Invalid lip projection input.')

function withTyped(array,run){
  const bytes=array.length*array.BYTES_PER_ELEMENT
  return withHeap(bytes,start=>{
    if(bytes)new Uint8Array(engine.memory.buffer,start,bytes)
      .set(new Uint8Array(array.buffer,array.byteOffset,bytes))
    return run(start,array.length)
  })
}
function withArrays(arrays,run){
  const ptrs=new Array(arrays.length),lens=new Array(arrays.length)
  const step=i=>{
    if(i===arrays.length)return run(ptrs,lens)
    return withTyped(arrays[i],(ptr,len)=>{ptrs[i]=ptr;lens[i]=len;return step(i+1)})
  }
  return step(0)
}

function findCurve(name){
  const entry=customFaceCurves.find(c=>c.name==='crv_lip_'+name)
  if(!entry)return null
  return entry.indices
}

function buildRig(rig){
  const profileOnly=!!import.meta.env?.HUMANOIT_PROFILE_ONLY
  let ph=[],up=[],lo=[],hasCurves=0,upperRim=[],lowerRim=[]
  if(profileOnly){
    upperRim=lipRims.upper
    lowerRim=lipRims.lower
  } else {
    const p=findCurve('philtrum_l'),u=findCurve('upper_outer_l'),l=findCurve('lower_outer_l')
    if(Array.isArray(p)&&Array.isArray(u)&&Array.isArray(l)){
      ph=p;up=u;lo=l;hasCurves=1
      upperRim=[...p].reverse().slice(0,-1).concat(u)
      lowerRim=l
    }
  }
  const seamIds=lipSeam.flat()
  const pairs=[]
  if(profileOnly||hasCurves===1){
    const needed=new Set([3896,...seamIds,...upperRim,...lowerRim,...ph,...up,...lo])
    for(const id of needed){
      if(typeof rig?.mirrorVertex!=='function')throw TypeError('rig.mirrorVertex is not a function')
      const mate=rig.mirrorVertex(id)
      if(!Number.isInteger(mate)||mate<0||mate>0xffffffff)throw Error('Invalid lip rig mirror.')
      pairs.push(id,mate)
    }
  }
  const spec=new Uint32Array(6+pairs.length+ph.length+up.length+lo.length)
  spec[0]=profileOnly?1:0
  spec[1]=hasCurves
  spec[2]=ph.length;spec[3]=up.length;spec[4]=lo.length;spec[5]=pairs.length/2
  let at=6
  for(const value of pairs)spec[at++]=value
  for(const value of ph)spec[at++]=value
  for(const value of up)spec[at++]=value
  for(const value of lo)spec[at++]=value
  const mirrorLen=n=>n>0?2*n-1:0
  const seamPoints=lipSeam.reduce((n,row)=>n+mirrorLen(row.length),0)
  const upperLen=profileOnly?lipRims.upper.length:(hasCurves?Math.max(0,ph.length-1)+up.length:0)
  const lowerLen=profileOnly?lipRims.lower.length:(hasCurves?lo.length:0)
  return {spec,totalLinePoints:mirrorLen(upperLen)+seamPoints+mirrorLen(lowerLen)}
}

function encodeTrace(trace){
  const curves=['upper','innerUpper','innerLower','lower'].map(key=>trace?.[key])
  let total=0
  for(const curve of curves)if(Array.isArray(curve))total+=curve.length
  const data=new Float64Array(9+2*total)
  let at=9
  for(let c=0;c<4;c++){
    const curve=curves[c],n=Array.isArray(curve)?curve.length:0
    data[c]=n
    for(let j=0;j<n;j++){
      const p=curve[j]
      if(Array.isArray(p)&&p.length===2&&typeof p[0]==='number'&&typeof p[1]==='number'){
        data[at++]=p[0];data[at++]=p[1]
      } else {
        data[at++]=NaN;data[at++]=NaN
      }
    }
  }
  const face=trace?.face
  const center=face?.eyeCenter
  let flags=0,cx=0,cy=0,ew=0,ea=0
  if(Array.isArray(center)&&center.length===2&&typeof center[0]==='number'&&typeof center[1]==='number'){
    flags|=1;cx=center[0];cy=center[1]
  }
  if(typeof face?.eyeWidth==='number'){flags|=2;ew=face.eyeWidth}
  if(typeof face?.eyeAngle==='number'){flags|=4;ea=face.eyeAngle}
  data[4]=flags;data[5]=cx;data[6]=cy;data[7]=ew;data[8]=ea
  return data
}

export function lipProjection(rig,trace){
  const {spec,totalLinePoints}=buildRig(rig)
  const traceData=encodeTrace(trace)
  const prepared=withArrays([spec,traceData],(p,l)=>engine.humanoit_lips_projection_prepare(p[0],l[0],p[1],l[1]))
  if(prepared<0)throw projectionError(prepared)
  const portrait=prepared===1
  return {portrait,project(positions,{yaw=0,pitch=0}={},offset){
    const pos=positions instanceof Float64Array?positions:new Float64Array(positions)
    let off64=EMPTY_F64,off32=EMPTY_F32
    if(offset instanceof Float32Array)off32=offset
    else if(offset instanceof Float64Array)off64=offset
    else if(offset!=null)off64=new Float64Array(offset)
    const outLen=9+(portrait?231:229)+2*totalLinePoints
    return withArrays([spec,traceData,pos,off64,off32],(p,l)=>
      withHeap(8*4,metaPtr=>withHeap(outLen*8,outPtr=>{
        const status=engine.humanoit_lips_projection_project(
          p[0],l[0],p[1],l[1],p[2],l[2],p[3],l[3],p[4],l[4],yaw,pitch,
          metaPtr,8,outPtr,outLen)
        if(status<0)throw projectionError(status)
        const meta=new Uint32Array(engine.memory.buffer,metaPtr,8)
        const lu=meta[0],liu=meta[1],lil=meta[2],ll=meta[3],resLen=meta[4]
        const placePortrait=meta[5]!==0,hasWe=meta[6]!==0,hasLe=meta[7]!==0
        const out=new Float64Array(engine.memory.buffer,outPtr,outLen)
        const view={yaw:out[0],pitch:out[1],roll:out[2],height:out[3],x:out[4],y:out[5]}
        const widthError=out[6],levelError=out[7],error=out[8]
        const residual=new Array(resLen)
        for(let i=0;i<resLen;i++)residual[i]=out[9+i]
        let at=9+resLen
        const readLine=n=>{
          const line=new Array(n)
          for(let i=0;i<n;i++){line[i]=[out[at],out[at+1]];at+=2}
          return line
        }
        const lines={upper:readLine(lu),innerUpper:readLine(liu),innerLower:readLine(lil),lower:readLine(ll)}
        const placement={portrait:placePortrait}
        if(hasWe)placement.widthError=widthError
        if(hasLe)placement.levelError=levelError
        return {lines,view,residual,placement,error}
      })))
  }}
}

export function projectLips({data,head,rig=data.head,trace,view}){
  const pos=rig.apply({positions:data.anchor},head).positions
  return lipProjection(rig,trace).project(pos,view)
}
