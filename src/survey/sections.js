import {engine,input,output,invoke} from '../blood.js'
import {surfaceControls} from './surface.js'

// Catmull-Rom interpolation of a small table of measurements. Distances
// down from the crown and anterior offsets are fractions of model height.
// Lateral and sagittal gains are percentages, independent of the pose.
export function validateSections({units,rows,armOffset}){
  if(!Number.isFinite(units)||!(units>0)||!Array.isArray(rows)||rows.length<2)
    throw Error('Invalid body section measurements')
  const table=new Float64Array(rows.length*4)
  for(let i=0;i<rows.length;i++){
    const row=rows[i]
    if(!Array.isArray(row)||row.length!==4)throw Error('Invalid body section measurements')
    for(let j=0;j<4;j++){
      const value=row[j]
      table[4*i+j]=typeof value==='number'?value:NaN
    }
  }
  const arm=typeof armOffset==='number'?armOffset:NaN,status=new Uint32Array(1)
  invoke(
    engine.humanoit_survey_validate_sections,
    units,
    input(Float64Array,table),
    arm,
    output(Uint32Array,status)
  )
  if(status[0]===1)throw Error('Invalid body section measurements')
  if(status[0]===2)throw Error('Invalid arm depth')
  if(status[0]!==0)throw Error('Invalid body section measurements')
}

const encoder=new TextEncoder()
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
function lengthOf(value,allowMissing){
  if(value==null){
    if(allowMissing)return 0
    throw RangeError('Invalid mesh dimensions or indices.')
  }
  if(typeof value.length!=='number'||!Number.isInteger(value.length)||value.length<0)
    throw RangeError('Invalid mesh dimensions or indices.')
  return value.length
}
function copyTo(target,offset,source,length){
  if(target.set)target.set(source.subarray?source.subarray(0,length):source,offset)
  else for(let i=0;i<length;i++)target[offset+i]=source[i]
}
function like(source,length){
  if(Array.isArray(source))return new Array(length)
  if(ArrayBuffer.isView(source))return new source.constructor(length)
  return new Float32Array(length)
}

export function fitSections(data,rest,detail){
  const shape=detail.sections
  validateSections(shape)
  if(!data||!data.anchor||!data.triangles||!Array.isArray(data.jointNames)||
    !data.contours||typeof data.contours.length!=='number'||
    !rest||!rest.positions||!rest.joints||!rest.raw)
    throw RangeError('Invalid mesh dimensions or indices.')
  const anchor=data.anchor,triangles=data.triangles,names=stringTable(data.jointNames)
  const contours=data.contours
  const count=contours.length
  const kinds=new Uint32Array(count),vertexOffsets=new Uint32Array(count+1),
    hasNormals=new Uint32Array(count),contourNormals=new Float32Array(count*3),
    hasAnchors=new Uint32Array(count),weightOffsets=new Uint32Array(count+1),
    anchorOffsets=new Uint32Array(count+1)
  const vertexLengths=new Array(count),anchorLengths=new Array(count),weightLengths=new Array(count)
  const kindsMap=new Map([['Semantic',0],['IndexedLine',1],['Axis',2],['Circumference',3]])
  let totalV=0,totalA=0,totalW=0
  for(let i=0;i<count;i++){
    const def=contours[i]
    if(!def)throw RangeError('Invalid mesh dimensions or indices.')
    const kind=kindsMap.get(def.type)??4
    kinds[i]=kind
    const vl=lengthOf(def.vertex,true),al=def.anchors?lengthOf(def.anchors,false):0,
      wl=kind===0?lengthOf(def.weights,true):0
    vertexLengths[i]=vl
    anchorLengths[i]=al
    weightLengths[i]=wl
    vertexOffsets[i]=totalV
    anchorOffsets[i]=totalA
    weightOffsets[i]=totalW
    totalV+=vl
    totalA+=al
    totalW+=wl
    if(def.normal!=null){
      hasNormals[i]=1
      for(let j=0;j<3;j++){
        const value=def.normal[j]
        contourNormals[3*i+j]=value===undefined?NaN:value
      }
    }
    if(def.anchors)hasAnchors[i]=1
  }
  vertexOffsets[count]=totalV
  anchorOffsets[count]=totalA
  weightOffsets[count]=totalW
  const contourVertices=new Uint32Array(totalV)
  for(let i=0;i<count;i++){
    const def=contours[i],vl=vertexLengths[i]
    if(vl)copyTo(contourVertices,vertexOffsets[i],def.vertex,vl)
  }
  const contourWeights=new Float64Array(totalW)
  for(let i=0;i<count;i++){
    const wl=weightLengths[i]
    if(wl)copyTo(contourWeights,weightOffsets[i],contours[i].weights,wl)
  }
  const anchorA=new Uint32Array(totalA),anchorB=new Uint32Array(totalA),
    anchorC=new Uint32Array(totalA),anchorU=new Float64Array(totalA),
    anchorV=new Float64Array(totalA),anchorW=new Float64Array(totalA)
  let apos=0
  for(let i=0;i<count;i++){
    const anchors=contours[i].anchors,al=anchorLengths[i]
    for(let j=0;j<al;j++){
      const sample=anchors[j]
      if(!sample||typeof sample.length!=='number'||sample.length<6)
        throw RangeError('Invalid mesh dimensions or indices.')
      anchorA[apos]=sample[0]
      anchorB[apos]=sample[1]
      anchorC[apos]=sample[2]
      anchorU[apos]=sample[3]
      anchorV[apos]=sample[4]
      anchorW[apos]=sample[5]
      apos++
    }
  }
  const rows=new Float64Array(shape.rows.length*4)
  for(let i=0;i<shape.rows.length;i++)for(let j=0;j<4;j++)rows[4*i+j]=shape.rows[i][j]
  const hasSurface=Boolean(shape.surface)
  const settings=new Float64Array(22)
  if(hasSurface){
    for(let i=0;i<surfaceControls.length;i++){
      const id=surfaceControls[i][0],n=shape.surface[id]??0
      settings[i]=typeof n==='number'?n:NaN
    }
  }
  const width=+(detail.sectionWidth??100),depth=+(detail.sectionDepth??100)
  const positions=rest.positions,joints=rest.joints
  const outPositions=like(positions,positions.length),
    outJoints=like(joints,joints.length),
    outNormals=new Float32Array(positions.length),
    outValues=new Float64Array(count),
    sampleCounts=new Uint32Array(count)
  let capacity=0
  for(let i=0;i<count;i++){
    const kind=kinds[i],vl=vertexLengths[i],al=anchorLengths[i]
    if(kind===1||kind===2)capacity+=hasAnchors[i]?al:vl
    else if(kind===3)capacity+=vl>0?vl+1:0
    else if(kind===4&&vl>=2)capacity+=(vl-1)*Math.floor(16/(vl-1))
  }
  const sampleA=new Uint32Array(capacity),sampleB=new Uint32Array(capacity),
    sampleC=new Uint32Array(capacity),sampleU=new Float64Array(capacity),
    sampleV=new Float64Array(capacity),sampleW=new Float64Array(capacity),
    status=new Uint32Array(2)
  invoke(
    engine.humanoit_survey_fit_sections,
    input(Float32Array,anchor),
    input(Uint32Array,triangles),
    anchor.length/3,
    input(Uint8Array,names.data),
    input(Uint32Array,names.offsets),
    input(Uint32Array,kinds),
    input(Uint32Array,vertexOffsets),
    input(Uint32Array,contourVertices),
    input(Uint32Array,hasNormals),
    input(Float32Array,contourNormals),
    input(Uint32Array,hasAnchors),
    input(Uint32Array,weightOffsets),
    input(Float64Array,contourWeights),
    input(Uint32Array,anchorOffsets),
    input(Uint32Array,anchorA),
    input(Uint32Array,anchorB),
    input(Uint32Array,anchorC),
    input(Float64Array,anchorU),
    input(Float64Array,anchorV),
    input(Float64Array,anchorW),
    input(Float32Array,positions),
    input(Float32Array,joints),
    input(Float64Array,rest.raw),
    shape.units,
    input(Float64Array,rows),
    shape.armOffset,
    width,
    depth,
    hasSurface?1:0,
    input(Float64Array,settings),
    output(Float32Array,outPositions),
    output(Float32Array,outJoints),
    output(Float32Array,outNormals),
    output(Float64Array,outValues),
    output(Uint32Array,sampleCounts),
    output(Uint32Array,sampleA),
    output(Uint32Array,sampleB),
    output(Uint32Array,sampleC),
    output(Float64Array,sampleU),
    output(Float64Array,sampleV),
    output(Float64Array,sampleW),
    output(Uint32Array,status)
  )
  if(status[0]===1)throw Error('Invalid body section measurements')
  if(status[0]===2)throw Error('Invalid arm depth')
  if(status[0]===3){
    const entry=surfaceControls[status[1]-1]
    throw Error('Invalid surface control '+(entry?entry[0]:'unknown'))
  }
  if(status[0]!==0)throw Error('Invalid body section measurements')
  let total=0
  for(let i=0;i<count;i++)total+=sampleCounts[i]
  if(total>capacity)throw RangeError('Invalid mesh dimensions or indices.')
  const samples=new Array(count)
  let offset=0
  for(let i=0;i<count;i++){
    const n=sampleCounts[i],list=new Array(n)
    for(let k=0;k<n;k++){
      list[k]=[sampleA[offset],sampleB[offset],sampleC[offset],sampleU[offset],sampleV[offset],sampleW[offset]]
      offset++
    }
    samples[i]=list
  }
  return {
    ...rest,
    positions:outPositions,
    joints:outJoints,
    normals:outNormals,
    samples,
    values:Array.from(outValues)
  }
}
