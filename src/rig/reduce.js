// A portable WebGL skinned mesh has four influences. Fitting on the
// animated surface keeps a small lip joint if it makes a large difference.
// The primary DNA files retain the complete original weight tables.
import {Matrix3,Matrix4,Vector3} from 'three'
import {HEAD,LEFT,RIGHT,LIDS,LASH} from '../head/archive.js'
import {reduceSamples} from './fit-weights.js'
import {poseRaw,mappedPoses} from './morphs.js'
import {engine,input,inOut,output,invoke} from '../blood.js'

const limit=24
// Minimise w'Gw subject to sum(w)=1, w>=0 and support size <=4.
// Eliminate the first weight, then use Schur complements of each leading
// minor. Testing the lower-dimensional faces handles boundary minimisers.
export function compactRows(rows,n,length,used,index,packed){
  if(!Number.isInteger(n)||n<0||!Number.isInteger(length)||length<0||
    rows.length<n*length||used.length<length||index.length<length||packed.length<n*length)
    throw RangeError('Invalid skin reduction dimensions.')
  const r=rows instanceof Float64Array?rows:Float64Array.from(rows)
  const u=used instanceof Uint8Array?used:Uint8Array.from(used)
  const ix=index instanceof Int32Array?index:Int32Array.from(index)
  const p=packed instanceof Float64Array?packed:Float64Array.from(packed)
  const result=new Uint32Array(1)
  invoke(engine.humanoit_rig_compact_rows,input(Float64Array,r),n,length,
    inOut(Uint8Array,u),inOut(Int32Array,ix),inOut(Float64Array,p),output(Uint32Array,result))
  if(u!==used)for(let i=0;i<used.length;i++)used[i]=u[i]
  if(ix!==index)for(let i=0;i<index.length;i++)index[i]=ix[i]
  if(p!==packed)for(let i=0;i<packed.length;i++)packed[i]=p[i]
  return result[0]
}

export function bestFour(G,n,w=new Float64Array(limit)){
  if(!Number.isInteger(n)||n<0||G.length<n*n)
    throw RangeError('Invalid skin reduction dimensions.')
  const g=G instanceof Float64Array?G:Float64Array.from(G)
  const target=w instanceof Float64Array?w:new Float64Array(w.length)
  invoke(engine.humanoit_rig_best_four,input(Float64Array,g),n,output(Float64Array,target))
  if(target!==w)for(let i=0;i<w.length;i++)w[i]=target[i]
  return w
}
function vertices(m,space){
  const out=new Float32Array((LIDS+LASH)*3),p=new Vector3()
  out.set(m.positions.subarray(0,3*HEAD))
  for(const [key,offset] of [['teeth',HEAD],['eyeLeft',LEFT],['eyeRight',RIGHT],['lashes',LIDS]]){
    const positions=m.head[key]
    for(let i=0;i<positions.length;i+=3)p.fromArray(positions,i).applyMatrix4(space.model).toArray(out,3*offset+i)
  }
  return out
}
export async function reduceWeights(rig,b,m,settings,options={}){
  const {progress,lambda=1,fit=0.85,metric}=options
  const raw=mappedPoses(b.head).map(entry=>poseRaw(b.head.rawControls,entry.channels))
  const count=raw.length,stride=12*count
  const pose=b.head.previewPose(settings),neutral=pose(new Float32Array(263)),target=new Float32Array(neutral.length)
  const ref=new Float32Array(neutral.length*count),posesWorld=new Float32Array(rig.bones.length*stride)
  const pos=vertices(m,rig.space)
  const p=new Vector3(),mat=new Matrix4()
  const rot=new Matrix3().setFromMatrix4(rig.space.root),extra=new Matrix3().setFromMatrix4(rig.space.model)
  try{
    for(let frame=0;frame<count;frame++){
      pose(raw[frame],target)
      for(let j=0;j<neutral.length;j+=3){
        p.set(target[j]-neutral[j],target[j+1]-neutral[j+1],target[j+2]-neutral[j+2])
        p.applyMatrix3(j<rig.space.faceEnd*3?rot:extra).multiplyScalar(1000).toArray(ref,j*count+frame*3)
      }
      rig.expression(raw[frame]);rig.root.updateMatrixWorld(true)
      for(let i=rig.count;i<rig.bones.length;i++){
        const e=mat.multiplyMatrices(rig.bones[i].matrixWorld,rig.skeleton.boneInverses[i]).elements
        for(let r=0;r<3;r++){
          const j=i*stride+12*frame+4*r
          posesWorld[j]=(e[r]-(r===0))*1000;posesWorld[j+1]=(e[r+4]-(r===1))*1000
          posesWorld[j+2]=(e[r+8]-(r===2))*1000;posesWorld[j+3]=e[r+12]*1000
        }
      }
      if(progress&&frame%12===0)await progress(.4*frame/count)
    }
  }finally{
    for(let i=rig.count;i<rig.bones.length;i++){
      const bone=rig.bones[i],rest=rig.bind[i]
      bone.position.copy(rest.position);bone.quaternion.copy(rest.quaternion);bone.scale.copy(rest.scale)
    }
    rig.root.updateMatrixWorld(true)
  }
  // Reuse the canonical expression samples to guard against overfitting
  // portable strand weights to the selected clip.
  if(rig.fiberFit)rig.fiberFit.reference={data:posesWorld,count}
  return reduceSamples(rig,pos,ref,posesWorld,count,{progress,metric,fit,lambda})
}
