// A normalized chart is a temporary input to material estimation. Only the
// four scalar channels and two artist-editable colors enter the document.
// Surface settings and pixel work run in humanoit.lips (Blood).
import {engine,withHeap} from '../blood.js'
import {lipMapWidth as W,lipMapHeight as H} from './map.js'

const fields=['upper','innerUpper','innerLower','lower']
const N=W*H
const MAP_CAP=6+9+4*Math.ceil((N*4)/3)
const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})
const EMPTY=new Uint8Array(0)
const EMPTY_F64=new Float64Array(0)
const surfaceMessages={
  [-101]:'Check the order of the lip marks.',
  [-102]:'Choose a larger mouth crop for surface detail.',
  [-103]:'Check the inner and outer edges. Both lips need visible surface.',
  [-104]:'Expected a 512 × 256 lip height chart.',
  [-105]:'Expected two opaque grayscale lip bands with a mid-gray base.',
  [-106]:'Generated relief lacks usable detail. Keep the local surface or try another generation.',
  [-107]:'Choose a closer mouth crop.',
  [-108]:'Expected a generated lip image.',
  [-109]:'Expected a 2:1 lip texture.',
  [-110]:'Expected RGBA image data.'
}
const mapMessages={
  [-201]:'Invalid lip map source',
  [-202]:'Invalid lip map size',
  [-203]:'Invalid lip map',
  [-204]:'Invalid lip map encoding',
  [-205]:'Invalid lip material value',
  [-206]:'Invalid lower lip color'
}
const surfaceError=code=>Error(mapMessages[code]??surfaceMessages[code]??'Invalid lip surface.')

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
function toBytes(values){
  if(values instanceof Uint8Array||values instanceof Uint8ClampedArray)
    return new Uint8Array(values.buffer,values.byteOffset,values.byteLength)
  if(Array.isArray(values))return Uint8Array.from(values)
  if(ArrayBuffer.isView(values))return new Uint8Array(values.buffer,values.byteOffset,values.byteLength)
  throw Error('Expected RGBA image data.')
}
function toF64(values){
  if(values instanceof Float64Array)return values
  if(ArrayBuffer.isView(values)||Array.isArray(values))return Float64Array.from(values)
  throw Error('Invalid lip surface.')
}

function encodeTrace(trace){
  const curves=fields.map(key=>trace?.[key])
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
  return data
}

function decodeLook(meta,colorText,mapText){
  return {
    lipMap:mapText,
    lipMapStrength:meta[0],
    lipColor:colorText.slice(0,7),
    lipLowerColor:colorText.slice(7,14),
    lipLowerMix:meta[1],
    lipTint:meta[2],
    lipGradient:meta[3],
    lipGloss:meta[4],
    lipDefinition:meta[5],
    lipScattering:meta[6],
    lipFeather:meta[7],
    lipCorners:meta[8],
    lipFine:meta[9],
    lipBounce:meta[10],
    lipDepth:meta[11]
  }
}

export function unwrapLips({data,width,height},trace){
  const length=data?.length
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<0||height<0||
    width>100000||height>100000||length!==width*height*4)
    throw Error('Expected RGBA image data.')
  const imageBytes=toBytes(data)
  const traceData=encodeTrace(trace)
  return withArrays([imageBytes,traceData],(p,l)=>
    withHeap(N*4,chartPtr=>withHeap(6*8,colorsPtr=>{
      const status=engine.humanoit_lips_unwrap_lips(
        p[0],l[0],width,height,p[1],l[1],chartPtr,N*4,colorsPtr,6)
      if(status<0)throw surfaceError(status)
      const chart=new Uint8ClampedArray(N*4)
      chart.set(new Uint8Array(engine.memory.buffer,chartPtr,N*4))
      const colors=new Float64Array(engine.memory.buffer,colorsPtr,6)
      return {chart,colors:[[colors[0],colors[1],colors[2]],[colors[3],colors[4],colors[5]]]}
    })))
}

export function surfaceExposure(trace){
  const traceData=encodeTrace(trace)
  return withArrays([traceData],(p,l)=>withHeap(8,outPtr=>{
    const status=engine.humanoit_lips_surface_exposure(p[0],l[0],outPtr,1)
    if(status<0)throw surfaceError(status)
    return new Float64Array(engine.memory.buffer,outPtr,1)[0]
  }))
}

export function estimateSurface({chart,colors},exposure=0){
  if(!chart||chart.length!==N*4)throw Error('Expected a 512 × 256 lip height chart.')
  if(!colors||colors.length<2||!colors[0]||!colors[1])throw Error('Invalid lip surface.')
  const chartBytes=toBytes(chart)
  const colorValues=new Float64Array(6)
  for(let side=0;side<2;side++)for(let c=0;c<3;c++){
    const value=colors[side][c]
    colorValues[side*3+c]=typeof value==='number'?value:NaN
  }
  return withArrays([chartBytes,colorValues],(p,l)=>
    withHeap(16*8,metaPtr=>withHeap(14,colorPtr=>withHeap(MAP_CAP,mapPtr=>{
      const status=engine.humanoit_lips_estimate_surface(
        p[0],l[0],p[1],l[1],exposure,metaPtr,16,colorPtr,14,mapPtr,MAP_CAP)
      if(status<0)throw surfaceError(status)
      const meta=new Float64Array(engine.memory.buffer,metaPtr,16)
      const colorText=decoder.decode(new Uint8Array(engine.memory.buffer,colorPtr,14))
      const mapText=decoder.decode(new Uint8Array(engine.memory.buffer,mapPtr,status))
      return decodeLook(meta,colorText,mapText)
    }))))
}

export function addGeneratedHeight(look,rgba){
  const length=rgba?.length
  if(length!==N*4)throw Error('Expected a 512 × 256 lip height chart.')
  const rgbaBytes=toBytes(rgba)
  const value=look?.lipMap
  const mapBytes=typeof value==='string'?encoder.encode(value):EMPTY
  return withArrays([mapBytes,rgbaBytes],(p,l)=>
    withHeap(MAP_CAP,mapPtr=>{
      const status=engine.humanoit_lips_add_generated_height(
        p[0],l[0],p[1],l[1],mapPtr,MAP_CAP)
      if(status<0)throw surfaceError(status)
      const mapText=decoder.decode(new Uint8Array(engine.memory.buffer,mapPtr,status))
      return {...look,lipMap:mapText}
    }))
}

function canvas(width,height){
  const c=document.createElement('canvas')
  c.width=width;c.height=height
  const g=c.getContext('2d',{willReadFrequently:true})
  if(!g)throw Error('Unable to allocate the lip texture.')
  return g
}
export async function captureLips(image,trace,projection){
  await image.decode?.()
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  const vertices=fields.flatMap(key=>trace[key])
  const xs=vertices.map(p=>p[0]),ys=vertices.map(p=>p[1])
  const x=Math.max(0,Math.floor(Math.min(...xs))-2),y=Math.max(0,Math.floor(Math.min(...ys))-2)
  const width=Math.min(w-x,Math.ceil(Math.max(...xs))+3-x),height=Math.min(h-y,Math.ceil(Math.max(...ys))+3-y)
  if(!(width>0&&height>0&&width*height<=16000000))throw Error('Choose a closer mouth crop.')
  const src=canvas(width,height)
  src.drawImage(image,-x,-y)
  const local=Object.fromEntries(fields.map(key=>[key,trace[key].map(([u,v])=>[u-x,v-y])]))
  const pixels=src.getImageData(0,0,width,height).data
  const imageBytes=toBytes(pixels)
  const traceData=encodeTrace(local)
  let hasProjection=false
  let anchor=EMPTY_F64,engineBytes=EMPTY,positions=EMPTY_F64,view=EMPTY_F64
  if(projection){
    const {body,positions:projPositions,view:projView}=projection
    const {anchor:projAnchor,engine:engineKind}=body
    const {yaw=0,pitch=0,roll=0}=projView
    anchor=toF64(projAnchor)
    positions=toF64(projPositions)
    engineBytes=encoder.encode(typeof engineKind==='string'?engineKind:'')
    view=new Float64Array([yaw,pitch,roll])
    hasProjection=true
  }
  return withArrays([imageBytes,traceData,anchor,engineBytes,positions,view],(p,l)=>
    withHeap(N*4,chartPtr=>withHeap(16*8,metaPtr=>withHeap(14,colorPtr=>withHeap(MAP_CAP,mapPtr=>{
      const status=engine.humanoit_lips_capture_lips_core(
        p[0],l[0],width,height,p[1],l[1],hasProjection?1:0,
        p[2],l[2],p[3],l[3],p[4],l[4],p[5],l[5],
        chartPtr,N*4,metaPtr,16,colorPtr,14,mapPtr,MAP_CAP)
      if(status<0)throw surfaceError(status)
      const chart=new Uint8ClampedArray(N*4)
      chart.set(new Uint8Array(engine.memory.buffer,chartPtr,N*4))
      const meta=new Float64Array(engine.memory.buffer,metaPtr,16)
      const colorText=decoder.decode(new Uint8Array(engine.memory.buffer,colorPtr,14))
      const mapText=decoder.decode(new Uint8Array(engine.memory.buffer,mapPtr,status))
      const look=decodeLook(meta,colorText,mapText)
      const g=canvas(W,H)
      g.putImageData(new ImageData(chart,W,H),0,0)
      return {look,chart:g.canvas.toDataURL('image/png')}
    })))))
}
export async function blendGenerated(look,imageURL){
  if(typeof imageURL!=='string'||imageURL.length>26e6||!/^data:image\/(png|jpeg|webp);base64,/.test(imageURL))
    throw Error('Expected a generated lip image.')
  const image=new Image()
  image.src=imageURL
  await image.decode()
  const {naturalWidth:w,naturalHeight:h}=image
  if(w<256||h<128||w*h>16000000||Math.abs(w/h-2)>.05)throw Error('Expected a 2:1 lip texture.')
  const g=canvas(W,H)
  g.drawImage(image,0,0,W,H)
  return addGeneratedHeight(look,g.getImageData(0,0,W,H).data)
}
