// Compensate for horizontal surface motion caused by pose, camera roll
// and perspective foreshortening. Keep the observed top and bottom of
// each strip as anchors so an inaccurate fit cannot sample the aperture.
import {engine,withHeap} from '../blood.js'

const CHART=512*256*4
const MAX_VERTICES=3_000_000
const encoder=new TextEncoder()

function withTyped(array,run){
  const bytes=array.length*array.BYTES_PER_ELEMENT
  return withHeap(bytes,start=>{
    if(bytes)new Uint8Array(engine.memory.buffer,start,bytes)
      .set(new Uint8Array(array.buffer,array.byteOffset,bytes))
    return run(start,array.length)
  })
}
function toF64(values){
  if(values instanceof Float64Array)return values
  if(ArrayBuffer.isView(values)||Array.isArray(values))return Float64Array.from(values)
  throw Error('Invalid lip registration input.')
}
function toBytes(values){
  if(values instanceof Uint8Array||values instanceof Uint8ClampedArray)
    return new Uint8Array(values.buffer,values.byteOffset,values.byteLength)
  if(Array.isArray(values))return Uint8Array.from(values)
  throw Error('Invalid lip registration input.')
}

export function registerChart(chart,{anchor,engine:engineKind},positions,view){
  const {yaw=0,pitch=0,roll=0}=view
  if(!chart||chart.length!==CHART)throw Error('Invalid lip registration input.')
  const anchorLength=anchor&&typeof anchor.length==='number'?anchor.length:-1
  if(!Number.isInteger(anchorLength)||anchorLength<0||anchorLength%3!==0||anchorLength>MAX_VERTICES)
    throw Error('Invalid lip registration input.')
  if(engineKind==='epic'&&anchorLength<21064*3)throw Error('Invalid lip registration input.')
  const positionLength=positions&&typeof positions.length==='number'?positions.length:-1
  if(!Number.isInteger(positionLength)||positionLength<Math.max(anchorLength,12075*3)||positionLength>MAX_VERTICES)
    throw Error('Invalid lip registration input.')
  const chartBytes=toBytes(chart)
  const anchorValues=toF64(anchor)
  const positionValues=toF64(positions)
  const engineBytes=encoder.encode(typeof engineKind==='string'?engineKind:'')
  const angles=new Float64Array([yaw,pitch,roll])
  return withTyped(chartBytes,(cp,cl)=>withTyped(anchorValues,(ap,al)=>
    withTyped(engineBytes,(ep,el)=>withTyped(positionValues,(pp,pl)=>
      withTyped(angles,(vp,vl)=>withHeap(CHART,out=>{
        const status=engine.humanoit_lips_register_chart(
          cp,cl,ap,al,ep,el,pp,pl,vp,vl,out,CHART)
        if(status<0)throw Error('Invalid lip registration input.')
        if(status===0)return chart
        const result=new Uint8ClampedArray(CHART)
        result.set(new Uint8Array(engine.memory.buffer,out,CHART))
        return result
      }))))))
}
