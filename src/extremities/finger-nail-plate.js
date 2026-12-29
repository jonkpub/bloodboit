import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute} from 'three'
import {engine,input,output,invoke} from '../blood.js'

// The Blood engine owns all fitted plate geometry. This adapter only packs
// the control values, resolves the affine local map from three probes, and
// fills the query height list from a procedural surface callback.
const INITIAL_QUERY_PAIRS=4096

let geometryCaps=null
function plateCaps(){
  if(geometryCaps)return geometryCaps
  const values=new Uint32Array(2)
  invoke(engine.humanoit_plate_sizes,output(Uint32Array,values))
  geometryCaps={vertices:values[0],indices:values[1]}
  return geometryCaps
}

function plateControls(c,id){
  return new Float64Array([
    c.fingerPlateEdge,
    c.fingerPlateTaper,
    c.fingerPlateArch,
    c.fingerPlateCurve,
    c.fingerPlateThickness,
    c.fingerPlateFold,
    c[id+'NailRoot']??0,
    c[id+'NailShoulder']??0,
    c[id+'NailEdge'],
    c[id+'NailTaper'],
    c[id+'NailTilt'],
  ])
}

function pumpQueries(controls,digit,sign,tip,radius){
  let points=new Float64Array(2*INITIAL_QUERY_PAIRS)
  const counts=new Uint32Array(1)
  for(let attempt=0;attempt<2;attempt++){
    invoke(engine.humanoit_plate_queries,
      input(Float64Array,controls),digit,sign,tip,radius,
      output(Float64Array,points),output(Uint32Array,counts))
    const pairs=counts[0]
    if(pairs*2<=points.length)return {points,pairs}
    points=new Float64Array(pairs*2)
  }
  throw RangeError('Blood returned an inconsistent finger plate query size.')
}

function surfaceHeights(surface,points,pairs){
  const heights=new Float64Array(pairs)
  for(let i=0;i<pairs;i++){
    const value=Number(surface(points[2*i],points[2*i+1]))
    heights[i]=Number.isFinite(value)?value:-Infinity
  }
  return heights
}

function localAffine(local){
  const origin=local(0,0)
  const alongA=local(1,0)
  const alongB=local(0,1)
  const tx=origin[0],ty=origin[1]
  return {
    tx,ty,
    m00:alongA[0]-tx,m01:alongB[0]-tx,
    m10:alongA[1]-ty,m11:alongB[1]-ty,
  }
}

function allocateOutputs(caps){
  return {
    positions:new Float32Array(3*caps.vertices),
    normals:new Float32Array(3*caps.vertices),
    uv:new Float32Array(2*caps.vertices),
    colors:new Float32Array(3*caps.vertices),
    indices:new Uint32Array(caps.indices),
    nailGap:new Float32Array(4*caps.vertices),
    nailFold:new Uint8Array(2*caps.vertices),
    channels:new Float64Array(4*caps.vertices),
    counts:new Uint32Array(4),
    thick:new Float64Array(1),
  }
}

function outputFields(out){
  return [
    output(Float32Array,out.positions),
    output(Float32Array,out.normals),
    output(Float32Array,out.uv),
    output(Float32Array,out.colors),
    output(Uint32Array,out.indices),
    output(Float32Array,out.nailGap),
    output(Uint8Array,out.nailFold),
    output(Float64Array,out.channels),
    output(Uint32Array,out.counts),
    output(Float64Array,out.thick),
  ]
}

function finishPlate(out){
  const vertices=out.counts[0]
  const indexCount=out.counts[1]
  const enamelCount=out.counts[2]
  const skinCount=out.counts[3]
  if(!vertices||!indexCount||enamelCount+skinCount!==indexCount)
    throw RangeError('Blood returned an invalid finger plate topology.')
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(
    out.positions.subarray(0,3*vertices),3))
  geo.setAttribute('uv',new Float32BufferAttribute(
    out.uv.subarray(0,2*vertices),2))
  geo.setAttribute('color',new Float32BufferAttribute(
    out.colors.subarray(0,3*vertices),3))
  geo.setIndex(Array.from(out.indices.subarray(0,indexCount)))
  geo.setAttribute('nailGap',new Float32BufferAttribute(
    out.nailGap.subarray(0,4*vertices),4))
  geo.setAttribute('nailFold',new Uint8BufferAttribute(
    out.nailFold.subarray(0,2*vertices),2,true))
  geo.setAttribute('normal',new Float32BufferAttribute(
    out.normals.subarray(0,3*vertices),3))
  geo.addGroup(0,enamelCount,0)
  if(skinCount>0)geo.addGroup(enamelCount,skinCount,1)
  const channels=Array.from(out.channels.subarray(0,4*vertices))
  return {geo,channels,thick:out.thick[0]}
}

export function fingerPlate({id,sign},{surface,local,tip,radius,plateMesh},c){
  const controls=plateControls(c,id)
  const digit=id==='thumb'?0:1
  const caps=plateCaps()
  if(plateMesh){
    const out=allocateOutputs(caps)
    invoke(engine.humanoit_plate_mesh,
      input(Float64Array,plateMesh.positions),
      input(Uint32Array,plateMesh.triangles),
      input(Float64Array,controls),
      digit,sign,tip,radius,
      plateMesh.offset,plateMesh.cos,plateMesh.sin,
      ...outputFields(out))
    return finishPlate(out)
  }
  const affine=localAffine(local)
  const {points,pairs}=pumpQueries(controls,digit,sign,tip,radius)
  const heights=surfaceHeights(surface,points,pairs)
  const out=allocateOutputs(caps)
  invoke(engine.humanoit_plate_replay,
    input(Float64Array,heights),
    input(Float64Array,controls),
    digit,sign,tip,radius,
    affine.tx,affine.ty,affine.m00,affine.m01,affine.m10,affine.m11,
    ...outputFields(out))
  return finishPlate(out)
}
