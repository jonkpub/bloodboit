import * as T from 'three'
import { engine, invoke, input, output, withHeap, withBytes, receive } from '../blood.js'

const defaults={color:new T.Color('#343441'),trim:new T.Color('#a6a3aa')}
const encoder=new TextEncoder()
const BONE_NAMES=['thigh_l','thigh_r','calf_l','calf_r','foot_l','foot_r','pelvis','spine_03']

function withTyped(Type,data,run) {
  if (!data || typeof data.length !== 'number' || !Number.isSafeInteger(data.length) || data.length < 0)
    throw new RangeError('Invalid skirt buffer length.')
  const bytes=data.length*Type.BYTES_PER_ELEMENT
  return withHeap(bytes,start=>{
    if (data.length) new Type(engine.memory.buffer,start,data.length).set(data)
    return run(start,data.length)
  })
}

function findBones(names) {
  if (!names || typeof names.map !== 'function') throw new TypeError('Invalid skirt body joint names.')
  const bytes=encoder.encode(names.join('\0'))
  return withBytes(bytes,(ptr,len)=>withHeap(32,outPtr=>{
    const status=engine.humanoit_skirt_find_bones(ptr,len,outPtr,8)
    if (status===0) {
      const view=new Uint32Array(engine.memory.buffer,outPtr,8)
      return Uint32Array.from(view)
    }
    if (status>=1 && status<=8) throw new Error('Missing joint: '+BONE_NAMES[status-1])
    throw new RangeError('Invalid skirt joint list.')
  }))
}

function fitEdges(anchor,triangles,long) {
  return withTyped(Float32Array,anchor,(anchorPtr,anchorLen)=>
    withTyped(Uint32Array,triangles,(triPtr,triLen)=>
      receive(1024,
        (outPtr,capacity)=>engine.humanoit_skirt_fit_edges(
          anchorPtr,anchorLen,triPtr,triLen,long?1:0,outPtr,capacity),
        parseFitEdges,
        fitEdgeError
      )
    )
  )
}

function fitEdgeError(code) {
  const reasons={
    '-1':'anchor is not a triangle list',
    '-2':'anchor contains a non-finite coordinate',
    '-3':'triangles are not a triangle list',
    '-4':'triangle vertex is out of range'
  }
  return new RangeError('Invalid skirt body: '+(reasons[String(code)]||'engine rejected input')+'.')
}

function parseFitEdges(bytes) {
  if (bytes.byteLength<16 || bytes.byteLength%4!==0)
    throw new RangeError('Invalid skirt fit edges response.')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const count=view.getUint32(0,true)
  const trunkLen=view.getUint32(4,true)
  const armsLen=view.getUint32(8,true)
  const idsLen=view.getUint32(12,true)
  if (16+4*(trunkLen+armsLen+idsLen)!==bytes.byteLength)
    throw new RangeError('Invalid skirt fit edges dimensions.')
  if (trunkLen%2!==0 || armsLen%2!==0 || idsLen>count)
    throw new RangeError('Invalid skirt fit edges dimensions.')
  const trunk=new Uint32Array(trunkLen),arms=new Uint32Array(armsLen),ids=new Uint32Array(idsLen)
  let offset=4
  for (let i=0;i<trunkLen;i++,offset++) {
    const value=view.getUint32(offset*4,true)
    if (value>=count) throw new RangeError('Invalid skirt fit edge vertex.')
    trunk[i]=value
  }
  for (let i=0;i<armsLen;i++,offset++) {
    const value=view.getUint32(offset*4,true)
    if (value>=count) throw new RangeError('Invalid skirt fit edge vertex.')
    arms[i]=value
  }
  for (let i=0;i<idsLen;i++,offset++) {
    const value=view.getUint32(offset*4,true)
    if (value>=count) throw new RangeError('Invalid skirt fit edge vertex.')
    ids[i]=value
  }
  return {count,trunk,arms,ids}
}

function readPose(m,count,minJoints) {
  if (!m || typeof m!=='object') throw new TypeError('Invalid skirt pose.')
  const positions=m.positions,joints=m.joints
  if (!positions || typeof positions.length!=='number') throw new TypeError('Invalid skirt pose positions.')
  if (!joints || typeof joints.length!=='number') throw new TypeError('Invalid skirt pose joints.')
  if (!m.samples) throw new TypeError('Invalid skirt pose samples.')
  const tape=m.samples[4]
  if (!tape || typeof tape.length!=='number') throw new TypeError('Invalid skirt waist samples.')
  if (!Number.isSafeInteger(positions.length) || positions.length!==count*3)
    throw new RangeError('Invalid skirt pose positions length.')
  if (!Number.isSafeInteger(joints.length) || joints.length<minJoints)
    throw new RangeError('Invalid skirt pose joints length.')
  const n=tape.length
  if (!Number.isSafeInteger(n) || n<=0 || n>0x100000 || !Number.isSafeInteger(3*n))
    throw new RangeError('Invalid skirt waist sample count.')
  const indices=new Uint32Array(3*n),weights=new Float64Array(3*n)
  for (let s=0;s<n;s++) {
    const sample=tape[s]
    if (!sample || sample.length!==6) throw new RangeError('Invalid skirt waist sample.')
    for (let q=0;q<3;q++) {
      const index=sample[q]
      if (!Number.isInteger(index) || index<0 || index>=count)
        throw new RangeError('Invalid skirt waist sample index.')
      indices[3*s+q]=index
    }
    weights[3*s]=sample[3]
    weights[3*s+1]=sample[4]
    weights[3*s+2]=sample[5]
    if (!Number.isFinite(weights[3*s]) || !Number.isFinite(weights[3*s+1]) ||
        !Number.isFinite(weights[3*s+2]))
      throw new RangeError('Invalid skirt waist sample weight.')
  }
  const stature=+m.stature
  if (!Number.isFinite(stature)) throw new RangeError('Invalid skirt pose stature.')
  return {positions,joints,indices,weights,count:n,stature}
}

function twill() {
  const size=engine.humanoit_skirt_twill_size()>>>0
  if (!Number.isSafeInteger(size) || size<=0 || size>4096) throw new RangeError('Invalid skirt twill size.')
  const length=4*size*size
  const mapData=new Uint8Array(length)
  const normalData=new Uint8Array(length)
  invoke(engine.humanoit_skirt_twill,output(Uint8Array,mapData),output(Uint8Array,normalData))
  const normalMap=new T.DataTexture(normalData,size,size)
  const map=new T.DataTexture(mapData,size,size)
  normalMap.name='Twill weave'
  map.name='Spun thread'
  map.colorSpace=T.SRGBColorSpace
  for (const tex of [map,normalMap]) {
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.magFilter=T.LinearFilter
    tex.anisotropy=4
    tex.generateMipmaps=true
    tex.needsUpdate=true
  }
  return {map,normalMap}
}

export function createSkirt(body) {
  if (!body || typeof body!=='object') throw new TypeError('Invalid skirt body.')
  const bones=findBones(body.jointNames)
  const edges=fitEdges(body.anchor,body.triangles,false)
  const maxBone=Math.max(...bones)
  const minJoints=(maxBone+1)*3

  const layout=new Uint32Array(3)
  invoke(engine.humanoit_skirt_layout,output(Uint32Array,layout))
  const rowCount=layout[0],count=layout[1],indexCount=layout[2]
  if (!Number.isSafeInteger(rowCount) || rowCount<2 || !Number.isSafeInteger(count) ||
      count<=0 || count>0x10000 || !Number.isSafeInteger(indexCount) || indexCount<=0 ||
      indexCount%6!==0 || indexCount>6*count)
    throw new RangeError('Invalid skirt geometry layout.')

  const group=new T.Group()
  group.name='Pleated dance skirt'
  const geometry=new T.BufferGeometry()
  const position=new Float32Array(3*count)
  const normal=new Float32Array(3*count)
  const colorData=new Float32Array(3*count)
  const uv=new Float32Array(2*count)
  const skinIndex=new Uint16Array(4*count)
  const skinWeight=new Float32Array(4*count)
  for (const [key,data,itemSize] of [
    ['position',position,3],['normal',normal,3],['color',colorData,3],['uv',uv,2],
    ['skinIndex',skinIndex,4],['skinWeight',skinWeight,4]
  ]) geometry.setAttribute(key,new T.BufferAttribute(data,itemSize).setUsage(T.DynamicDrawUsage))
  const indices=new Uint16Array(indexCount)
  invoke(engine.humanoit_skirt_build_indices,output(Uint16Array,indices))
  geometry.setIndex(new T.Uint16BufferAttribute(indices,1))
  const surface=twill()
  const mat=new T.MeshPhysicalMaterial({
    name:'Graphite twill and twin woven stripes',vertexColors:true,
    roughness:.713,metalness:.007,side:T.DoubleSide,
    sheen:.26,sheenRoughness:.69,sheenColor:new T.Color('#797888'),
    ...surface,normalScale:new T.Vector2(.39,.39)
  })
  const mesh=new T.Mesh(geometry,mat)
  mesh.name='Knife pleats'
  mesh.castShadow=mesh.receiveShadow=true
  group.add(mesh)
  const materialState=new Float64Array(3)

  function update(m,style={}) {
    const {mode='studio',color=defaults.color,trim=defaults.trim}=style
    const length=style.length??0
    const pose=readPose(m,edges.count,minJoints)
    const modeId=mode==='studio'?0:mode==='wire'?1:2
    invoke(engine.humanoit_skirt_update,
      input(Uint32Array,edges.trunk),input(Uint32Array,edges.arms),input(Uint32Array,edges.ids),edges.count,
      bones[0],bones[1],bones[2],bones[3],bones[4],bones[5],bones[6],bones[7],0,
      input(Float32Array,pose.positions),input(Float32Array,pose.joints),
      input(Uint32Array,pose.indices),input(Float64Array,pose.weights),pose.count,
      pose.stature,
      modeId,color.r,color.g,color.b,trim.r,trim.g,trim.b,length,
      output(Float32Array,position),output(Float32Array,normal),output(Float32Array,colorData),
      output(Float32Array,uv),output(Uint16Array,skinIndex),output(Float32Array,skinWeight),
      output(Float64Array,materialState)
    )
    mat.wireframe=materialState[0]!==0
    mat.normalScale.setScalar(materialState[1])
    mat.sheen=materialState[2]
    for (const attr of Object.values(geometry.attributes)) attr.needsUpdate=true
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }

  function dispose() {
    group.remove(mesh)
    geometry.dispose();surface.map.dispose();surface.normalMap.dispose();mat.dispose()
  }

  return {group,update,dispose}
}
