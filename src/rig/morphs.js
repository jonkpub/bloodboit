import {performanceSettings} from '../head/performance.js'
import {expressionNames} from '../character/expressions.js'
import epicTables from '../epic/tables.js'
import {engine,withBytes,receive,input,output,invoke} from '../blood.js'
const profileOnly=import.meta.env?.HUMANOIT_PROFILE_ONLY
const poses=profileOnly?expressionNames.map(name=>({name})):epicTables['rig/mapping.json']
export function mappedPoses(head){
  if(!profileOnly)return poses
  if(!head?.mappedExpressions)throw Error('Missing expression calibration. Update the browser character files.')
  return head.mappedExpressions
}
import {LIDS,LASH} from '../head/archive.js'
export {poses}
export const shapeVersion=1,shapeStride=(LIDS+LASH)*3
const header=16,bytes=header+4*shapeStride*poses.length
const tag=0x41524b31
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const POSE_MESSAGE=new Uint8Array(128),POSE_STATUS=new Uint32Array(2)

function encodeList(names){
  const parts=[],offsets=new Uint32Array(names.length+1)
  let total=0
  for(let i=0;i<names.length;i++){
    const bytes=encoder.encode(String(names[i]))
    parts.push(bytes)
    offsets[i]=total
    total+=bytes.length
  }
  offsets[names.length]=total
  const bytes=new Uint8Array(total)
  for(let i=0;i<parts.length;i++)bytes.set(parts[i],offsets[i])
  return {bytes,offsets}
}

export function poseRaw(rawControls,channels,amount=1){
  const controls=encodeList(rawControls)
  const entries=Object.entries(channels)
  const channelsEncoded=encodeList(entries.map(([key])=>key))
  const amounts=new Float64Array(entries.length)
  for(let i=0;i<entries.length;i++)amounts[i]=entries[i][1]
  const raw=new Float32Array(263)
  invoke(engine.humanoit_rig_pose_raw,
    input(Uint8Array,controls.bytes),input(Uint32Array,controls.offsets),
    input(Uint8Array,channelsEncoded.bytes),input(Uint32Array,channelsEncoded.offsets),
    input(Float64Array,amounts),amount,
    output(Float32Array,raw),output(Uint8Array,POSE_MESSAGE),output(Uint32Array,POSE_STATUS))
  if(POSE_STATUS[0]){
    const length=Math.min(POSE_STATUS[1],POSE_MESSAGE.length)
    throw Error(decoder.decode(POSE_MESSAGE.subarray(0,length)))
  }
  return raw
}

async function fitBuffer(head,settings,progress){
  const entries=mappedPoses(head)
  const pose=head.previewPose(settings)
  const neutral=pose(new Float32Array(263))
  const buffer=new ArrayBuffer(bytes)
  const view=new DataView(buffer)
  view.setUint32(0,tag)
  view.setUint32(4,shapeVersion,true)
  view.setUint32(8,poses.length,true)
  view.setUint32(12,shapeStride,true)
  for(const [i,entry] of entries.entries()){
    const dst=new Float32Array(buffer,header+4*i*shapeStride,shapeStride)
    pose(poseRaw(head.rawControls,entry.channels),dst)
    let peak=0
    for(let j=0;j<dst.length;j++){
      const delta=dst[j]-neutral[j]
      // Lower than one micrometre. Suppress floating point FK noise so
      // dormant regions have exactly zero displacement in sparse glTF.
      dst[j]=Math.abs(delta)<1e-6?0:delta
      peak=Math.max(peak,Math.abs(dst[j]))
    }
    if(!Number.isFinite(peak)||peak>.4||peak<.000001)throw Error('Unstable pose '+entry.name)
    if(progress&&i%4===0)await progress(i+1,poses.length)
  }
  return buffer
}
function gzipShapes(data){
  return withBytes(data,(start,size)=>receive(Math.max(1024,size>>>2),
    (out,n)=>engine.humanoit_rig_gzip_shapes(start,size,out,n),
    wire=>wire.slice(),()=>Error('Shape compression failed.')))
}
export async function fittedShapes(head,settings,progress){
  const buffer=await fitBuffer(head,settings,progress)
  return gzipShapes(new Uint8Array(buffer))
}
function shapeViews(buffer,offset=0){
  return poses.map(({name},i)=>({name,delta:new Float32Array(buffer,offset+header+i*4*shapeStride,shapeStride)}))
}
export async function transientShapes(head,settings,progress){
  return shapeViews(await fitBuffer(head,settings,progress))
}
export function decodeShapes(data){
  const packed=data instanceof Uint8Array?data:
    data instanceof ArrayBuffer?new Uint8Array(data):
    new Uint8Array(data.buffer||data,data.byteOffset||0,data.byteLength)
  const names=encoder.encode(JSON.stringify(poses.map(entry=>entry.name)))
  const expected=poses.length*shapeStride*4
  const bad=()=>{throw Error('Incompatible expression shape data. Rebuild the local rig.')}
  return withBytes(packed,(start,size)=>withBytes(names,(nameStart,nameSize)=>
    receive(expected,(out,n)=>engine.humanoit_rig_decode_shapes(start,size,nameStart,nameSize,out,n),
      wire=>{
        if(wire.length!==expected)bad()
        const copy=wire.slice()
        const values=new Float32Array(copy.buffer,0,expected/4)
        return poses.map(({name},i)=>({name,delta:values.subarray(i*shapeStride,(i+1)*shapeStride)}))
      },bad)))
}

// The neutral signature and the 51-shape file format predate this option.
// Old attachments are legacy fits. Changing the look never rewrites them.
export function requiresRefit(s){
  const source=s.attachments.rigShapes
  if(!source)return Boolean(engine.humanoit_rig_requires_refit(0))
  return Boolean(engine.humanoit_rig_requires_refit(1|
    (Number(source.faceFidelity===true)<<1)|(Number(s.look?.faceFidelity===true)<<2)))
}
export async function loadRigShapes(head,s,read,progress){
  const source=s.attachments.rigShapes
  if(!source)return null
  const saved=decodeShapes(await read(source.id))
  if(!requiresRefit(s))return saved
  return transientShapes(head,{...performanceSettings(s),expression:{},rawExpression:{}},progress)
}
