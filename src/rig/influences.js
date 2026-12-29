// Call enableFullSkin(gltf.scene) immediately after GLTFLoader.parseAsync.
// The file itself is standard glTF with multiple JOINTS_n / WEIGHTS_n sets.
// This optional adapter teaches Three's WebGLRenderer about the extra sets.
import {MeshDepthMaterial,MeshDistanceMaterial,RGBADepthPacking} from 'three'
import {engine,withBytes,receive,input,inOut,output,invoke} from '../blood.js'
const installed=new WeakSet(),setup=new WeakSet()
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const MESSAGE=new Uint8Array(128)
const STATUS=new Uint32Array(2)

function collectSet(attr,count,out,offset,Type){
  const itemSize=attr.itemSize
  if(itemSize===4&&!attr.isInterleavedBufferAttribute&&attr.array&&attr.array.subarray){
    if(attr.array.length>=count*4){out.set(attr.array.subarray(0,count*4),offset);return}
  }
  for(let i=0;i<count;i++)for(let c=0;c<4;c++){
    const value=attr.getComponent(i,c)
    out[offset+i*4+c]=Type===Float32Array?Number.isFinite(value)?value:NaN:value>>>0
  }
}
function packSets(weights,joints,count){
  const flatW=new Float32Array(weights.length*count*4)
  const flatJ=new Uint32Array(joints.length*count*4)
  for(let k=0;k<weights.length;k++){
    collectSet(weights[k],count,flatW,k*count*4,Float32Array)
    collectSet(joints[k],count,flatJ,k*count*4,Uint32Array)
  }
  return {flatW,flatJ}
}
function sets(geometry){
  const a=geometry.attributes
  const weights=[a.skinWeight],joints=[a.skinIndex]
  for(let n=1;a['weights_'+n]&&a['joints_'+n];n++){
    weights.push(a['weights_'+n]);joints.push(a['joints_'+n])
  }
  if(weights.length<2)return
  if(!setup.has(geometry)){
    // GLTFLoader normalizes the first four weights to unity unconditionally.
    // The remaining sets preserve their original mass.
    const count=weights[0].count
    for(let k=0;k<weights.length;k++){
      const attr=weights[k]
      if(!attr||attr.count<count)throw Error('Invalid skin weights.')
    }
    const packed=packSets(weights,joints,count)
    const outWeights=new Float32Array(count*4)
    invoke(engine.humanoit_rig_skin_sets,input(Float32Array,packed.flatW),count,weights.length,
      output(Float32Array,outWeights),output(Uint8Array,MESSAGE),output(Uint32Array,STATUS))
    if(STATUS[0]){
      const length=Math.min(STATUS[1],MESSAGE.length)
      throw Error(decoder.decode(MESSAGE.subarray(0,length)))
    }
    const base=weights[0]
    if(base.itemSize===4&&!base.isInterleavedBufferAttribute&&base.array?.set&&base.array.length>=outWeights.length)
      base.array.set(outWeights)
    else for(let i=0;i<count;i++)for(let c=0;c<4;c++)base.setComponent(i,c,outWeights[i*4+c])
    base.needsUpdate=true
    setup.add(geometry)
  }
  return {weights,joints}
}
function patchShader(shader,count){
  const source=encoder.encode(shader)
  return withBytes(source,(start,size)=>receive(Math.max(1024,size*2),
    (out,n)=>engine.humanoit_rig_skin_patch_shader(start,size,count,out,n),
    bytes=>decoder.decode(bytes),()=>Error('Invalid skin shader.')))
}
function patchMaterial(mat,count){
  const old=mat.onBeforeCompile,cache=mat.customProgramCacheKey()
  mat.onBeforeCompile=function(shader,renderer){
    old.call(this,shader,renderer)
    shader.vertexShader=patchShader(shader.vertexShader,count)
  }
  mat.customProgramCacheKey=()=>cache+'|joined-'+count
  mat.needsUpdate=true
  return mat
}
export function enableFullSkin(scene){
  let total=0
  scene.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||installed.has(mesh))return
    const data=sets(mesh.geometry)
    if(!data)return
    const {weights,joints}=data
    const copy=mat=>patchMaterial(mat.clone(),weights.length)
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(copy):copy(mesh.material)
    mesh.customDepthMaterial=patchMaterial(new MeshDepthMaterial({depthPacking:RGBADepthPacking}),weights.length)
    mesh.customDistanceMaterial=patchMaterial(new MeshDistanceMaterial(),weights.length)
    const count=weights[0].count
    mesh.applyBoneTransform=function(id,out){
      const {bones,boneInverses}=this.skeleton
      if(!Number.isInteger(id)||id<0||id>=count)
        return out.setScalar(0).applyMatrix4(this.bindMatrixInverse)
      const packed=packSets(weights,joints,count)
      const boneCount=bones.length
      if(boneInverses.length!==boneCount)throw RangeError('Invalid skeleton dimensions.')
      const worlds=new Float64Array(boneCount*16),inverses=new Float64Array(boneCount*16)
      for(let i=0;i<boneCount;i++){
        worlds.set(bones[i].matrixWorld.elements,i*16)
        inverses.set(boneInverses[i].elements,i*16)
      }
      const bind=Float64Array.from(this.bindMatrix.elements)
      const bindInverse=Float64Array.from(this.bindMatrixInverse.elements)
      const result=Float64Array.of(out.x,out.y,out.z)
      invoke(engine.humanoit_rig_skin_transform,
        input(Float32Array,packed.flatW),input(Uint32Array,packed.flatJ),
        weights.length,count,id,
        input(Float64Array,worlds),input(Float64Array,inverses),
        input(Float64Array,bind),input(Float64Array,bindInverse),
        inOut(Float64Array,result))
      return out.set(result[0],result[1],result[2])
    }
    mesh.boundingBox=mesh.boundingSphere=null
    installed.add(mesh);total++
  })
  return total
}
