// Fit a translation correction to the original facial preview. Rotations,
// scales, the bind pose and the DNA stay unchanged. This conversion is local
// to a baked animation. The base pose evaluator remains the source of truth.
import {Matrix3,Vector3,Group} from 'three'
import {HEAD,LEFT,RIGHT,LIDS,LASH} from '../head/archive.js'
import {follower} from '../portrait/surface.js'
import {restDentition} from '../head/dental-envelope.js'
import {biteTransfer} from './dental-transfer.js'

import {engine,input,output,inOut,invoke} from '../blood.js'

// Pack the fixed sparse factor once. Keep the compact arrays in the host
// so independent animation jobs can interleave on the same WASM instance.
function factor(n,matrix,offsets=[],ids=[],weights=[],importance=[]){
  if(!Number.isSafeInteger(n)||n<1||n>2048)throw RangeError('Invalid facial joint count.')
  const capacity=n*(n-1)/2
  const inverse=new Float64Array(n),starts=new Uint32Array(n+1)
  const rows=new Uint32Array(capacity),gains=new Float64Array(capacity)
  try{
    invoke(engine.humanoit_rig_factor_skin,input(Float64Array,matrix),input(Uint32Array,offsets),
      input(Uint16Array,ids),input(Float64Array,weights),input(Float64Array,importance),
      output(Float64Array,inverse),output(Uint32Array,starts),output(Uint32Array,rows),output(Float64Array,gains))
  }catch(cause){throw Error('The animation skin matrix is singular.',{cause})}
  return [input(Float64Array,inverse),input(Uint32Array,starts),
    input(Uint32Array,rows.slice(0,starts[n])),input(Float64Array,gains.slice(0,starts[n]))]
}

export function factorSkin(matrix,n){
  const terms=factor(n,matrix)
  return rhs=>{
    invoke(engine.humanoit_rig_solve_skin,...terms,inOut(Float64Array,rhs))
    return rhs
  }
}
export function facialTransfer(rig,b,m,settings){
  const N=LIDS+LASH,n=rig.bones.length-rig.count
  if(n<1||n>2048)throw RangeError('Invalid facial joint count.')
  const lower=m.head.layout?.jaws?.[1]
  const bite=settings?.faceFidelity===true&&lower&&biteTransfer(m.head)
  // A rigid pin represents many procedural crown vertices. Preserve their
  // registration while mixed weights in the lining follow soft tissue.
  const importance=new Float64Array(N).fill(1)
  if(bite)for(const [i,{start,end}] of restDentition(m.head).arches.entries()){
    const {ids}=m.head.layout.jaws[i]
    for(const id of ids)importance[HEAD+id]=(end-start)/ids.length
  }
  const offsets=new Uint32Array(N+1)
  const keys=[],values=[]
  for(let i=0;i<N;i++){
    const row=rig.multi?rig.multi.face(i):rig.influences(i)
    for(const [joint,w] of row){
      const k=joint-rig.count
      if(k<0)continue
      if(!Number.isInteger(k)||k>=n)throw RangeError('Unknown facial joint.')
      keys.push(k);values.push(w)
    }
    offsets[i+1]=keys.length
  }
  const ids=new Uint16Array(keys),weights=new Float64Array(values)
  const terms=factor(n,[],offsets,ids,weights,importance)
  const u=new Vector3(),v=u.clone()
  const pose=b.head.previewPose(settings),source=pose(new Float32Array(263)),dst=source.slice()
  const rot=new Matrix3().setFromMatrix4(rig.space.root)
  const extra=[['teeth',HEAD],['eyeLeft',LEFT],['eyeRight',RIGHT],['lashes',LIDS]]
  const points=new Float32Array(N*3),target=points.slice()
  points.set(m.positions.subarray(0,HEAD*3))
  const anchors=[m.head.anchor.slice(),m.head.anchor.slice()],group=new Group(),align=follower(b.anchor,group)
  let index=0
  for(const [name,start] of extra){
    const raw=m.head[name]
    for(let k=0;k<raw.length;k+=3)u.fromArray(raw,k).applyMatrix4(rig.space.model).toArray(points,k+start*3)
  }
  const driver=bite&&rig.influences(HEAD+lower.ids[0])[0][0]
  // The coupled attachment delta is relative to the native positions.
  // Keep that frame intact as the solver switches to fitted coordinates.
  const base=bite?points.slice():points
  if(bite)bite(points.subarray(HEAD*3,LEFT*3),rig.space.model)
  function desired(raw){
    // follower caches its reference by object identity. Alternate buffers
    // like the live animation player so each expression gets a fresh frame.
    const anchor=anchors[index^=1]
    pose(raw,dst)
    for(let j=0;j<HEAD*3;j+=3){
      u.fromArray(dst,j).sub(v.fromArray(source,j))
      v.fromArray(m.head.anchor,j).add(u).toArray(anchor,j)
      u.applyMatrix3(rot).add(v.fromArray(points,j)).toArray(target,j)
    }
    align(target,anchor)
    for(const [name,start] of extra){
      const ref=m.head[name]
      for(let k=0,j=start*3;k<ref.length;k+=3,j+=3){
        u.fromArray(dst,j).sub(v.fromArray(source,j))
        if(start<rig.space.faceEnd)u.applyMatrix3(rot).add(v.fromArray(base,j))
        else u.add(v.fromArray(ref,k)).applyMatrix4(group.matrix)
        u.toArray(target,j)
      }
    }
  }
  const mouth=target.subarray(HEAD*3,LEFT*3)
  const matrices=new Float64Array(n*16),bind=new Float64Array(n*16),delta=new Float64Array(n*3)
  for(let i=0;i<n;i++)rig.skeleton.boneInverses[i+rig.count].toArray(bind,i*16)
  return function(raw,world,corrections){
    if(!raw.some(Boolean))return
    desired(raw)
    const clearance=bite&&bite(mouth,HEAD<rig.space.faceEnd?rig.space.model:group.matrix)
    for(let i=0;i<n;i++){
      world[i+rig.count].toArray(matrices,i*16)
      corrections[i+rig.count].toArray(delta,i*3)
    }
    invoke(engine.humanoit_rig_transfer_skin,input(Float32Array,points),input(Float32Array,target),
      input(Uint32Array,offsets),input(Uint16Array,ids),input(Float64Array,weights),input(Float64Array,importance),
      input(Float64Array,matrices),input(Float64Array,bind),...terms,inOut(Float64Array,delta))
    for(let i=0;i<n;i++)corrections[i+rig.count].fromArray(delta,3*i)
    if(bite)corrections[driver].add(clearance)
  }
}
