import {engine,input,output,invoke} from '../blood.js'

export const profileOffsets={
  waistDepth:['Waist forward',-22,22],
  lumbarCurve:['Lumbar arch',-14,14],
  thighDepth:['Upper thigh forward',-20,20],
  seatBlend:['Seat to thigh',-12,12],
  shoulderDepth:['Shoulder forward',-16,16],
  shoulderRoot:['Shoulder attachment',-10,12],
  neckBlend:['Nape transition',-10,10]
}

const encoder=new TextEncoder()
const ids=Object.keys(profileOffsets)

function stringTable(names){
  const encoded=new Array(names.length)
  let size=0
  for(let i=0;i<names.length;i++){
    const value=encoder.encode(names[i])
    encoded[i]=value
    size+=value.length
  }
  const data=new Uint8Array(size),offsets=new Uint32Array(names.length+1)
  let at=0
  for(let i=0;i<names.length;i++){
    offsets[i]=at
    data.set(encoded[i],at)
    at+=encoded[i].length
  }
  offsets[names.length]=at
  return {data,offsets}
}

// Work in the unposed body. Use the same centerline field for skin and
// joints, but keep the local rear surface corrections off the skeleton.
export function profileField(data,rest,config){
  if(!ids.some(id=>config[id]))return
  if(!data||!Array.isArray(data.jointNames)||!rest||!rest.joints)
    throw RangeError('Invalid mesh dimensions or indices.')
  const values=new Float64Array(ids.length)
  for(let i=0;i<ids.length;i++){
    const value=config[ids[i]]
    values[i]=Number.isFinite(value)?value:0
  }
  const names=stringTable(data.jointNames),out=new Float64Array(11)
  invoke(
    engine.humanoit_survey_profile_shift,
    input(Uint8Array,names.data),
    input(Uint32Array,names.offsets),
    input(Float32Array,rest.joints),
    input(Float64Array,values),
    output(Float64Array,out)
  )
  if(!out[10])return
  const waist=out[0],arch=out[1],thigh=out[2],seat=out[3],shoulder=out[4],
    root=out[5],nape=out[6],hip=out[7],leg=out[8],trunk=out[9]
  const evaluate=engine.humanoit_survey_profile_eval
  return (y,z,arm,ax,ay,joint)=>
    evaluate(waist,arch,thigh,seat,shoulder,root,nape,hip,leg,trunk,y,z,arm,ax,ay,joint?1:0)
}
