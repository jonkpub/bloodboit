import {Matrix4,Vector3} from 'three'
import {engine,input,output,invoke} from '../blood.js'
import {beds} from './nails.js'
import {fingers} from './controls.js'

const registrations=new WeakMap()
const encoder=new TextEncoder()

const newFrame=()=>({origin:new Vector3(),x:new Vector3(),y:new Vector3(),z:new Vector3(),basis:new Matrix4()})

function toF64(values){
  if(values instanceof Float64Array)return values
  if(values==null)return new Float64Array(0)
  if(ArrayBuffer.isView(values)||Array.isArray(values))return Float64Array.from(values)
  throw Error('Invalid finger bed numeric input.')
}

function toU32(values){
  if(values instanceof Uint32Array)return values
  if(values==null)return new Uint32Array(0)
  if(ArrayBuffer.isView(values)||Array.isArray(values))return Uint32Array.from(values)
  throw Error('Invalid finger bed index input.')
}


export function fingerBeds(body){
  if(registrations.has(body))return registrations.get(body)
  const {jointNames,jointIds,offsets,jointRotation,jointBase,anchor,nailMask}=body
  const names=jointNames??[]
  const base=toF64(jointBase)
  const rotation=toF64(jointRotation)
  const offset=toU32(offsets)
  const ids=toU32(jointIds)
  const anchorValues=toF64(anchor)
  const maskValues=toF64(nailMask)
  const triangleValues=body.triangles?toU32(body.triangles):new Uint32Array(0)
  const meta=new Uint32Array(1+10*12)
  const indices=new Uint32Array(maskValues.length)
  const masks=new Uint32Array(maskValues.length)
  const sampleAt=new Uint32Array(maskValues.length)
  const sampleWeights=new Float64Array(3*maskValues.length)
  const faces=new Uint32Array(triangleValues.length)
  const nameBytes=encoder.encode(names.join('\0'))
  invoke(engine.humanoit_plate_frame_beds,
    input(Uint8Array,nameBytes),
    input(Float64Array,base),
    input(Float64Array,rotation),
    input(Uint32Array,offset),
    input(Uint32Array,ids),
    input(Float64Array,anchorValues),
    input(Float64Array,maskValues),
    input(Uint32Array,triangleValues),
    output(Uint32Array,meta),
    output(Uint32Array,indices),
    output(Uint32Array,masks),
    output(Uint32Array,sampleAt),
    output(Float64Array,sampleWeights),
    output(Uint32Array,faces))
  if(meta[0]===0xffffffff){
    const code=meta[1]
    if(code===2)throw Error('Insufficient nail bed samples for '+names[meta[2]])
    throw Error('Invalid finger bed input.')
  }
  const list=[]
  for(let m=0;m<meta[0];m++){
    const at=1+m*12
    const joint=meta[at]
    const sideIndex=meta[at+1]
    const digit=meta[at+2]
    const side=sideIndex===0?'left':'right'
    const id=fingers[digit]
    const sign=side==='left'?1:-1
    const indexAt=meta[at+3],indexCount=meta[at+4]
    const maskAt=meta[at+5],maskCount=meta[at+6]
    const sampleIndex=meta[at+7],sampleCount=meta[at+8]
    const faceAt=meta[at+9],faceCount=meta[at+10]
    const samples=[]
    for(let i=0;i<sampleCount;i++){
      const s=(sampleIndex+i)*3
      samples.push({k:sampleAt[sampleIndex+i],
        weights:new Vector3(sampleWeights[s],sampleWeights[s+1],sampleWeights[s+2])})
    }
    const map={
      side,
      id,
      sign,
      joint,
      jointName:names[joint],
      jointRotation,
      bed:beds[id+'_03'],
      indices:Array.from(indices.subarray(indexAt,indexAt+indexCount)),
      mask:Array.from(masks.subarray(maskAt,maskAt+maskCount)),
      samples,
      faces:body.triangles?Array.from(faces.subarray(faceAt,faceAt+faceCount)):undefined,
    }
    list.push(map)
  }
  registrations.set(body,list)
  return list
}

const frameBuffers=new WeakMap()
function frameInput(map){
  let data=frameBuffers.get(map)
  if(!data||data.points.length!==3*map.samples.length){
    const count=3*map.samples.length
    data={points:new Float64Array(count),weights:new Float64Array(count),
      align:new Float64Array(9),out:new Float64Array(13)}
    frameBuffers.set(map,data)
  }
  return data
}

// The pose changes every frame. Transfer only the points used by this nail.
export function fingerFrame(map,p,frame){
  const {points,weights,align,out}=frameInput(map)
  for(const [i,{k,weights:w}] of map.samples.entries()){
    points[3*i]=p[k]
    points[3*i+1]=p[k+1]
    points[3*i+2]=p[k+2]
    w.toArray(weights,3*i)
  }
  const e=frame.alignment?.elements
  if(e)for(let col=0;col<3;col++)for(let row=0;row<3;row++)
    align[3*col+row]=e[(e.length===9?3:4)*col+row]
  invoke(engine.humanoit_plate_frame_frame,
    input(Float64Array,points),input(Float64Array,weights),e?1:0,
    input(Float64Array,align),output(Float64Array,out))
  frame.origin.fromArray(out,0)
  frame.x.fromArray(out,3)
  frame.y.fromArray(out,6)
  frame.z.fromArray(out,9)
  frame.radius=out[12]
  if(e&&frame.basis)frame.basis.makeBasis(frame.x,frame.y,frame.z)
  return frame
}

// Remap absolute rig offsets to a dense patch. A full figure can have hundreds
// of thousands of points; fitting one plate should copy just its fingertip.
function surfaceFields(map,rest,rotations){
  if(!map.faces?.length)throw Error('Missing fingertip triangles for '+map.jointName)
  const vertices=new Map()
  const index=i=>{
    if(!Number.isSafeInteger(i)||i<0||3*i+2>=rest.length)
      throw RangeError('Invalid finger bed vertex.')
    if(!vertices.has(i))vertices.set(i,vertices.size)
    return vertices.get(i)
  }
  const samples=map.samples
  const sampleAt=Uint32Array.from(samples,s=>3*index(s.k/3))
  const weights=new Float64Array(3*samples.length)
  for(const [i,s] of samples.entries())s.weights.toArray(weights,3*i)
  const indices=Uint32Array.from(map.indices,index),faces=Uint32Array.from(map.faces,index)
  const positions=new Float64Array(3*vertices.size)
  for(const [src,dest] of vertices)
    for(let c=0;c<3;c++)positions[3*dest+c]=rest[3*src+c]
  const joint=4*map.joint
  if(!Number.isSafeInteger(joint)||joint<0||joint+4>rotations.length)
    throw RangeError('Invalid finger bed joint.')
  return [0,map.sign,input(Uint32Array,sampleAt),input(Float64Array,weights),
    input(Uint32Array,indices),input(Uint32Array,faces),input(Float64Array,positions),
    input(Float64Array,rotations.slice(joint,joint+4))]
}
function parseSurface(data){
  if(data.length<35||data[0]!==1)throw Error('Invalid finger bed surface response.')
  const posLen=data[1],triLen=data[2],pointsLen=data[3],keysLen=data[4]
  const offsetsLen=data[5],cellTrisLen=data[6]
  let at=35
  if(at+posLen+triLen+pointsLen+keysLen+offsetsLen+cellTrisLen!==data.length)
    throw Error('Invalid finger bed surface response.')
  const positions=data.slice(at,at+posLen);at+=posLen
  const triangles=new Uint32Array(triLen)
  for(let i=0;i<triLen;i++)triangles[i]=data[at+i]
  at+=triLen
  const triPoints=data.slice(at,at+pointsLen);at+=pointsLen
  const cellKeys=data.slice(at,at+keysLen);at+=keysLen
  const cellOffsets=new Uint32Array(offsetsLen)
  for(let i=0;i<offsetsLen;i++)cellOffsets[i]=data[at+i]
  at+=offsetsLen
  const cellTriangles=new Uint32Array(cellTrisLen)
  for(let i=0;i<cellTrisLen;i++)cellTriangles[i]=data[at+i]
  at+=cellTrisLen

  const frame=newFrame()
  frame.origin.set(data[7],data[8],data[9])
  frame.x.set(data[10],data[11],data[12])
  frame.y.set(data[13],data[14],data[15])
  frame.z.set(data[16],data[17],data[18])
  frame.radius=data[19]
  frame.alignment=new Matrix4().set(
    data[20],data[23],data[26],0,
    data[21],data[24],data[27],0,
    data[22],data[25],data[28],0,
    0,0,0,1)
  const offset=data[31],axisCos=data[32],axisSin=data[33]
  // The live plate path passes the mesh to Blood once. A one-off height
  // query also works without retaining an allocation in the WASM heap.
  function surface(a,b){
    let height
    invoke((...args)=>{
      height=engine.humanoit_plate_frame_sample(...args)
      return true
    },input(Float64Array,triPoints),input(Float64Array,cellKeys),
      input(Uint32Array,cellOffsets),input(Uint32Array,cellTriangles),
      offset,axisCos,axisSin,a,b)
    return height
  }
  const local=(a,b)=>[offset+axisCos*a+axisSin*b,axisCos*b-axisSin*a]
  return {
    frame,
    surface,
    local,
    radius:data[29],
    tip:data[30],
    plateMesh:{
      positions,
      triangles,
      offset,
      cos:axisCos,
      sin:axisSin,
    },
  }
}

export function fingerBedSurface(map,rest,rotations=map.jointRotation){
  const fields=surfaceFields(map,rest,rotations)
  let capacity=Math.max(4096,64+12*map.faces.length+map.indices.length*2)
  for(let attempt=0;attempt<2;attempt++){
    const data=new Float64Array(capacity)
    let count
    invoke((...args)=>{
      count=engine.humanoit_plate_frame_surface(...args)
      return count>0
    },...fields,output(Float64Array,data))
    if(count<=capacity)return parseSurface(data.subarray(0,count))
    capacity=count
  }
  throw Error('Inconsistent finger bed surface response.')
}
