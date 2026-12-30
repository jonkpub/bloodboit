// Independent glTF playback for the web/CLI tests and the native Bloodshot
// probe. Both compare against the same absolute times, including a backseek.
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {request} from '../../src/blood.js'

export const times=[0,.017,.425,1.2,1.891,2.4,.425]
export const gestures=[
  {design:{...request('hands.new'),preset:'open',resolution:2},target:'pinch'},
  {design:{...request('hands.new'),preset:'open',side:'left',scale:.8,resolution:1.8,
    controls:{wristTurn:28,indexLength:24}},target:'ok'},
  {design:{...request('hands.new'),preset:'relaxed',side:'left',scale:1.35,resolution:2.6,
    nails:false,controls:{wristTurn:43,indexLength:6}},target:'fist'}
]

export async function player(bytes){
  const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  const {scene,animations}=await new GLTFLoader().parseAsync(data,'')
  const mixer=new T.AnimationMixer(scene),action=mixer.clipAction(animations[0])
  action.setLoop(T.LoopOnce,1)
  action.clampWhenFinished=true
  const parts=[]
  scene.traverse(m=>{if(m.isSkinnedMesh)parts.push(m)})
  const bones=parts[0].skeleton.bones
  const at=t=>{
    action.reset().play()
    mixer.setTime(t)
    scene.updateMatrixWorld(true)
    for(const m of parts)m.skeleton.update()
  }
  return {parts,bones,at}
}

export async function checkHand(bytes,design,target){
  const {parts,bones,at}=await player(bytes)
  assert.equal(parts.length,design.nails?2:1)
  assert.equal(bones.length,21)
  const point=new T.Vector3()
  const keys=[]
  for(const t of times){
    at(t)
    let mix
    for(const part of parts){
      const w=part.morphTargetInfluences
      assert.equal(w.length,3)
      assert.ok(w.every(v=>v>=0&&v<=1))
      assert.ok(Math.abs(w.reduce((s,v)=>s+v,0)-1)<1e-6)
      if(mix)assert.deepEqual(w,mix)
      mix=w
    }
    if(t===0)assert.deepEqual([...mix],[1,0,0])
    // glTF encodes 2.4 as a float32; the JS double is just before that key.
    if(t===2.4)assert.ok(mix[0]>1-1e-6&&mix[1]<1e-6&&mix[2]===0)
    if(t===1.2)assert.deepEqual([...mix],[0,0,1])
    if(t===.425)assert.ok(mix[1]>0&&mix[1]<1&&mix[2]===0)
    const pose=bones.map(b=>b.getWorldPosition(new T.Vector3()))
    keys.push(pose)
    if(t===0||t===1.2||t===2.4){
      const {joints,names}=request('hands.inspect',{...design,preset:t===1.2?target:design.preset})
      for(const [i,p] of joints.entries()){
        assert.equal(bones[i].name,names[i])
        assert.ok(pose[i].distanceTo(point.set(p.x,p.y,p.z))<1e-6,`${names[i]} at ${t}s`)
      }
    }
  }
  assert.deepEqual(keys.at(-1),keys[2])
  assert.ok(keys[0][8].distanceTo(keys[3][8])>.025,'index tip must move')
  for(const m of parts){
    const {position,skinWeight,skinIndex}=m.geometry.attributes
    for(let i=0;i<position.count;i++){
      let sum=0
      for(let k=0;k<4;k++){
        assert.ok(skinIndex.getComponent(i,k)<21)
        const w=skinWeight.getComponent(i,k)
        assert.ok(w>=0&&w<=1)
        sum+=w
      }
      assert.ok(Math.abs(sum-1)<1e-6)
    }
  }
}
