import assert from 'node:assert/strict'
import test from 'node:test'
import {BufferAttribute,BufferGeometry} from 'three'
import {makeLandmarks,makeRegions} from '../../src/body/regions.js'
import {angles} from '../../src/body/pose-data.js'
import {request} from '../../src/blood.js'
import {blankAccessory} from '../../src/content/accessories.js'
import {inspectContact} from '../../src/posing/inspect-contact.js'
import {poseIds} from '../../src/posing/poses.js'
import {centeredBind,displacement} from '../../src/state/normal-fit.js'

test('body masks survive seam expansion and retain independent snapshots',()=>{
  const base=Float32Array.from([0,173,2,63,102.98,24.48,-63,102.98,24.48,18,1,10,0,135,0])
  const weights=new Float32Array(40)
  const jointIds=new Uint8Array(40)
  for(const [i,id] of [113,43,78,5,0].entries()){
    weights[8*i]=1
    jointIds[8*i]=id
  }
  const baseIndex=Uint32Array.from([3,0,2,1,4,1])
  const input={base,weights,jointIds,baseIndex}
  const {map,regions}=makeRegions(input)
  assert.equal(Object.keys(map).length,17)
  assert.deepEqual([...regions.torso],[0,0,0,0,1,0])
  assert.deepEqual([...regions.head],[0,1,0,0,0,0])
  assert.deepEqual([...regions.hands],[0,0,1,1,0,1])
  assert.deepEqual([...regions.toes],[1,0,0,0,0,0])
  for(const [name,row] of Object.entries(map)){
    assert.deepEqual(regions[name],Float32Array.from(baseIndex,i=>row[i]))
  }
  const {crown,left,right}=makeLandmarks(Float32Array.from(base,x=>x*.01))
  assert.deepEqual([crown,left.index,right.index],[0,1,2])
  assert.throws(()=>makeRegions({...input,weights:weights.subarray(1)}),RangeError)
  assert.throws(()=>makeRegions({...input,baseIndex:[5]}),RangeError)
  assert.throws(()=>makeLandmarks(base.subarray(1)),RangeError)
  jointIds.fill(0)
  assert.equal(makeRegions(input).regions.hands[3],0)
  assert.equal(regions.hands[3],1)
})

test('normal calibration uses centimetres and preserves signed seed values',()=>{
  const originMesh=[-1,0,1,2,0,-3,2,3,2]
  assert.deepEqual([...centeredBind({vertexCount:3,originMesh})],[-200,-100,100,100,-100,-300,100,200,200])
  assert.deepEqual([...displacement(4,-1)],[
    -0.4671415826305747,-0.9993405085988343,-0.5534559451043606,-0.7075957041233778,
  ])
  const points=[...originMesh]
  points[0]=NaN
  assert.throws(()=>centeredBind({originMesh:points,vertexCount:3}),/Invalid normal calibration surface/)
  assert.throws(()=>centeredBind({originMesh,vertexCount:4}),/Invalid normal calibration surface/)
})

test('plane contact uses indexed points and excludes lower, unused vertices',()=>{
  const patch=new BufferGeometry()
  try{
    patch.setAttribute('position',new BufferAttribute(Float32Array.from([
      0,-32,0, 0,1,1, 1,.25,1, 0,2,3,
    ]),3))
    patch.setIndex([1,2,3])
    assert.deepEqual(inspectContact(patch,.5),{distance:-.25,sampled:false})
    patch.setIndex([1,4,2])
    assert.throws(()=>inspectContact(patch,0),RangeError)
  }finally{patch.dispose()}
})

test('pose lookup and accessory defaults agree across editor and command APIs',()=>{
  assert.deepEqual(poseIds.slice(0,5),['a','t','relaxed','stride','squat'])
  assert.deepEqual(request('bodysolver.pose.list'),Object.keys(angles))
  for(const [name,values] of Object.entries(angles))
    assert.deepEqual(request('bodysolver.pose.angles',{name}),values)
  assert.deepEqual(blankAccessory(),request('starter.accessory_blank'))
})
