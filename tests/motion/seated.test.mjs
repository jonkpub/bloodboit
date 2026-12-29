import assert from 'node:assert/strict'
import test from 'node:test'
import {sitting,seatedExpression,seatedRig,seatedTrack} from '../../src/motion/sitting.js'
import {setupSitting,sittingView} from '../../src/motion/sitting-setup.js'
import polish from '../../src/motion/sitting-polish.json' with {type:'json'}
import {packStreamHair,prepareStreamBody} from '../../src/motion/sitting-store.js'
import {sourceFootDetail} from '../../src/extremities/foot-detail.js'
import {unpackLockMotion} from '../../src/hair-studio/locks/codec.js'

const close=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`)

test('seated capture holds the last foot key and eases through a whole idle loop',()=>{
  const idle={length:2.25,sampler(){return t=>({raw:Float32Array.of(t,.5),time:t})}}
  const track=new Float32Array(sitting.frames*60)
  track[0]=1;track[60]=3;track[91]=6;track[track.length-1]=8
  const read=seatedTrack(track.buffer,idle).sampler()
  assert.equal(sitting.length,4654/30)
  const first=read(0)
  assert.equal(first.feet.right[0],1)
  assert.equal(first.weight,0)
  assert.equal(first.time,0)
  const next=read(.5/sitting.fps)
  assert.equal(next.feet.right[0],2)
  assert.equal(next.feet.left[1],3)
  close(next.raw[0],next.time*next.weight)
  const end=read(sitting.length)
  assert.equal(end.feet.left[29],8)
  close(end.weight,0)
  close(end.raw[0],0)
  assert.throws(()=>seatedTrack(track.subarray(1),idle),/Invalid seated/)
  track[11]=NaN
  assert.throws(()=>seatedTrack(track,idle),/Invalid seated/)
})

test('seated expression works with partial rigs and leaves unbound channels alone',()=>{
  assert.equal(seatedExpression(null),null)
  const apply=seatedExpression(['eyeLookRightL','eyeLookLeftL','eyeBlinkL','mouthCornerPullR','unrelated'])
  const raw=Float32Array.of(0,0,.25,0,.7)
  apply(raw,0,1)
  close(raw[0],0);close(raw[1],.24);close(raw[3],.34);close(raw[4],.7)
  assert.ok(raw.every(Number.isFinite))
  assert.throws(()=>apply(raw.subarray(0,3),0,1))
})

test('support corrects the two legs independently while the upper body follows idle',()=>{
  const jointNames=['calf_r','thigh_r','spine_03','head','clavicle_l']
  const anchor=Float32Array.of(-.2,.125,0,.2,.1,0,-.3,0,0,.2,.3,0)
  const rig=seatedRig({jointNames,anchor})
  const d=new Float64Array(jointNames.length*9),idle=d.slice().fill(2)
  rig.adjust(d,d.slice(),idle,.5)
  assert.deepEqual([...d.slice(0,18)],Array(18).fill(0))
  assert.deepEqual([...d.slice(21,24)],[.055,.055,.055])
  close(d[30],.48);close(d[39],.03)
  const positions=anchor.slice(),joints=Float32Array.of(0,.5,0,0,.75,0)
  positions[4]=-.25;positions[10]=-1
  const feet={right:new Float32Array(30),left:new Float32Array(30)}
  feet.right[24]=2;feet.left[24]=4
  const digits={right:{padCompression:60},left:{}}
  const {arm,pressure}=rig.support({positions,joints},feet,digits)
  close(feet.right.correction,.003);close(feet.left.correction,.255)
  close(arm,(.25-.029-.003)*169)
  close(pressure.right,.6);close(pressure.left,.7)
  assert.equal(pressure.digits,digits)
  assert.throws(()=>rig.support({positions:positions.subarray(0,3),joints},feet,digits))
})

test('seated defaults match the polish and independent foot controls',()=>{
  const state={look:{other:7},digits:{left:{other:3}},poseGround:0,keepRootHeight:true,fittedArms:1,footContact:true}
  setupSitting(state)
  assert.equal(state.look.nailColor,polish.nailColor)
  assert.equal(state.look.nailTint,polish.nailTint)
  assert.deepEqual(state.look.footDetail,sourceFootDetail)
  assert.deepEqual(state.digits.right,{...polish.digits,padCompression:80,plantarFolds:85})
  assert.equal(state.digits.left.other,3)
  assert.equal(state.look.other,7)
  assert.equal(state.pose,'sitting')
  for(const k of ['poseGround','keepRootHeight','fittedArms','footContact'])assert.ok(!(k in state))
  state.look.footDetail.left.arch=-800
  assert.notEqual(sourceFootDetail.left.arch,-800)
  assert.deepEqual(sittingView(),sittingView({fov:20},1))
  assert.deepEqual(sittingView({fov:40},2).target,[0,1.27,.32])
})

test('seated preview stores compact poses, preserves large values and keeps lock rows independent',()=>{
  const motion=new Float32Array(96*2)
  motion[0]=.01;motion[95]=5;motion[96]=-.031
  const short=Float32Array.of(.123456,.8,-.250002),long=Float32Array.of(9,8,7)
  const data={samples:[{positions:[short,long],motion,fan:new Uint8Array(48)}],layouts:[]}
  prepareStreamBody(data)
  const [frame]=data.packedBody.samples
  assert.deepEqual(frame.positions[0],Int16Array.of(2469,0,-5000))
  close(short[0],2469/20000)
  assert.equal(frame.positions[1],long)
  assert.ok(!('motion' in frame)&&!('fan' in frame))
  const [packet]=packStreamHair(data)
  assert.equal(packet.byteLength,packet.buffer.byteLength)
  assert.deepEqual(unpackLockMotion(packet),motion)
  assert.equal(motion[95],5)
})
