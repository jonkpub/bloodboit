import * as T from 'three'
import {engine,input,output,invoke} from '../blood.js'

function remappedAttribute(attr,values,itemSize){
  const src=attr.array
  const dst=new src.constructor(values.length)
  if(dst.set)dst.set(values)
  else for(let i=0;i<values.length;i++)dst[i]=values[i]
  const result=new T.BufferAttribute(dst,itemSize,attr.normalized)
  result.name=attr.name
  return result
}

function packGeometry(geometry,position){
  const attrEntries=Object.entries(geometry.attributes)
  const morphEntries=Object.entries(geometry.morphAttributes)
  const morphTargets=morphEntries.flatMap(([,targets])=>targets)
  const vertices=position.count
  const offsets=[],lengths=[],itemSizes=[],interleaved=[]
  const sources=[]
  let total=0,totalItems=0
  const add=(attr,isMorph)=>{
    const itemSize=attr.itemSize,src=attr.array
    if(!Number.isInteger(itemSize)||itemSize<=0||!src||typeof src.length!=='number')
      throw RangeError('Invalid mesh dimensions or indices.')
    const expected=vertices*itemSize
    if(src.length!==expected||(!isMorph&&attr.count!==vertices))
      throw RangeError('Invalid mesh dimensions or indices.')
    if(!Number.isSafeInteger(total+src.length))throw RangeError('Invalid mesh dimensions or indices.')
    offsets.push(total)
    lengths.push(src.length)
    itemSizes.push(itemSize)
    interleaved.push(Number(Boolean(attr.isInterleavedBufferAttribute)))
    sources.push(src)
    total+=src.length
    totalItems+=itemSize
  }
  for(const [,attr] of attrEntries)add(attr,false)
  for(const target of morphTargets)add(target,true)
  const values=new Float32Array(total)
  for(let i=0;i<sources.length;i++)values.set(sources[i],offsets[i])
  return {attrEntries,morphEntries,morphTargets,values,offsets,lengths,itemSizes,interleaved,
    totalItems,vertices,positionIndex:attrEntries.findIndex(([name])=>name==='position')}
}

function groupRanges(groups){
  const ranges=new Uint32Array(groups.length*2)
  for(let i=0;i<groups.length;i++){
    ranges[i*2]=groups[i].start
    ranges[i*2+1]=groups[i].count
  }
  return ranges
}

// Simplify an indexed mesh for real-time game budgets while preserving
// skinning weights, UVs, normals, morph targets and border seams.
export async function simplifyGeometry(geometry,{ratio=0.5,error=0.01,lockBorder=true}={}){
  if(!(ratio>0&&ratio<=1)||!(error>=0&&Number.isFinite(error)))
    throw Error('Choose a simplification ratio in (0, 1] and a finite error bound.')
  const index=geometry.getIndex(),position=geometry.getAttribute('position')
  const targets=Object.values(geometry.morphAttributes).flat()
  const group=geometry.groups[0]
  if(ratio===1||!index||!position||index.count<9||geometry.groups.length>1||
    (group&&(group.start!==0||group.count!==index.count))||
    (targets.length&&!geometry.morphTargetsRelative)||
    [...Object.values(geometry.attributes),...targets].some(attr=>attr.isInterleavedBufferAttribute)){
    const triangles=index?index.count/3:0
    return {simplified:false,trianglesBefore:triangles,trianglesAfter:triangles,
      verticesBefore:position?.count||0,verticesAfter:position?.count||0,error:0}
  }
  const indexArray=index.array instanceof Uint32Array?index.array:new Uint32Array(index.array)
  if(!indexArray.length||indexArray.length%3!==0)
    throw RangeError('Invalid mesh dimensions or indices.')
  const packed=packGeometry(geometry,position)
  const outItems=packed.vertices*packed.totalItems
  if(!Number.isSafeInteger(outItems))throw RangeError('Invalid mesh dimensions or indices.')
  const outIndex=new Uint32Array(indexArray.length)
  const outValues=new Float32Array(outItems)
  const meta=new Float64Array(8)
  const groupCount=geometry.groups.length
  const flags=1|(Number(Boolean(geometry.morphTargetsRelative))<<1)|(Number(Boolean(lockBorder))<<2)
  invoke(engine.humanoit_rig_simplify_geometry,
    input(Uint32Array,indexArray),flags,
    input(Float32Array,packed.values),
    input(Uint32Array,Uint32Array.from(packed.offsets)),
    input(Uint32Array,Uint32Array.from(packed.lengths)),
    input(Uint32Array,Uint32Array.from(packed.itemSizes)),
    input(Uint8Array,Uint8Array.from(packed.interleaved)),
    packed.attrEntries.length,packed.positionIndex,
    input(Uint32Array,Uint32Array.from(packed.morphEntries.map(([,ts])=>ts.length))),
    groupCount,input(Uint32Array,groupRanges(geometry.groups)),
    ratio,error,
    output(Uint32Array,outIndex),output(Float32Array,outValues),output(Float64Array,meta))
  if(!meta[0])return {simplified:false,trianglesBefore:meta[1],trianglesAfter:meta[2],
    verticesBefore:meta[3],verticesAfter:meta[4],error:meta[5]}
  const unique=meta[4],newLength=meta[2]*3
  const compactIndex=unique<=65535?new Uint16Array(newLength):new Uint32Array(newLength)
  compactIndex.set(outIndex.subarray(0,newLength))
  let at=0
  for(const [name,attr] of packed.attrEntries){
    const count=unique*attr.itemSize
    geometry.setAttribute(name,remappedAttribute(attr,outValues.subarray(at,at+count),attr.itemSize))
    at+=count
  }
  for(const [name,targets] of packed.morphEntries){
    geometry.morphAttributes[name]=targets.map(attr=>{
      const count=unique*attr.itemSize
      const next=remappedAttribute(attr,outValues.subarray(at,at+count),attr.itemSize)
      at+=count
      return next
    })
  }
  geometry.setIndex(new T.BufferAttribute(compactIndex,1))
  if(geometry.groups.length===1)geometry.groups[0].count=compactIndex.length
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return {simplified:true,trianglesBefore:meta[1],trianglesAfter:meta[2],
    verticesBefore:meta[3],verticesAfter:unique,error:meta[5]}
}

export async function optimizeGameScene(out,options={}){
  const seen=new Set()
  const stats={meshes:0,trianglesBefore:0,trianglesAfter:0,verticesBefore:0,verticesAfter:0}
  const geometries=[],ribbons=new Set()
  out.traverse(obj=>{
    if(!obj.isMesh||!obj.geometry||seen.has(obj.geometry))return
    seen.add(obj.geometry)
    // Fiber expression targets are emitted from ordered pairs at write
    // time. Arbitrary triangle collapse would invalidate that attachment.
    if(obj.userData.faceHair)ribbons.add(obj.geometry)
    geometries.push(obj.geometry)
  })
  for(const geometry of geometries){
    const result=await simplifyGeometry(geometry,ribbons.has(geometry)?{...options,ratio:1}:options)
    if(result.simplified)stats.meshes++
    stats.trianglesBefore+=result.trianglesBefore
    stats.trianglesAfter+=result.trianglesAfter
    stats.verticesBefore+=result.verticesBefore
    stats.verticesAfter+=result.verticesAfter
  }
  if(out.userData?.ultrahuman)out.userData.ultrahuman.lod={
    ratio:options.ratio??0.5,trianglesBefore:stats.trianglesBefore,trianglesAfter:stats.trianglesAfter
  }
  return stats
}
