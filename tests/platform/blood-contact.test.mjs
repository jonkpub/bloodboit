// Fitted, independently mirrored hand samples. These tests use the live
// editor bindings and the compiled Blood engine without a character pack.
import assert from 'node:assert/strict'
import test from 'node:test'
import {engine,input,invoke,inOut,request} from '../../src/blood.js'
import {handContact} from '../../src/dynamics/contact.js'
import {bindHandContacts} from '../../src/dynamics/hand-bindings.js'
import {rollFingerPads} from '../../src/dynamics/finger-roll.js'
import {createPalmContact} from '../../src/dynamics/palm.js'
import {factor,substitute} from '../../src/dynamics/small-system.js'

test('a mirrored fingertip affects the opposite arm and its own pad without double charging the roll',()=>{
  for(const side of ['l','r']){
    const other=side==='l'?'r':'l',sign=side==='l'?1:-1
    const ids={side:[other,side,side],['hand_'+side]:0,['index_01_'+side]:1,
      ['index_02_'+side]:2,['index_03_'+side]:3}
    const binding=bindHandContacts(ids)
    assert.equal(binding.slots.length,request('footloads.hand_slots').length)
    const regions={arms:[0,1],hands:[2],torso:[],legs:[]}
    const positions=Float32Array.of(.07008,.006*sign,0,.07008,.006*sign,0,.07008,.004*sign,0)
    const frame={positions,joints:[-.08,0,0,0,0,0,.036,0,0,.06,0,0],
      rotations:[0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,1]}
    const pressure=new Float32Array(3)
    const touch=handContact(frame,regions,ids,1,pressure,binding)
    assert.equal(touch.count,1)
    assert.ok(Math.abs(touch.maxOverlap-.0025)<1e-8)
    assert.ok(sign*positions[1]>.0076&&sign*positions[7]<.004)
    assert.equal(pressure[1],0)
    const tip=positions.slice()
    rollFingerPads(frame,ids,regions,1,pressure,binding)
    assert.equal(frame.positions,positions)
    assert.deepEqual(positions,tip)
    assert.equal(positions[4],Math.fround(.006*sign))
    const before=pressure.slice()
    assert.throws(()=>handContact(frame,{...regions,torso:[99]},ids,1,pressure,binding),RangeError)
    assert.throws(()=>rollFingerPads({...frame,rotations:frame.rotations.with(1,NaN)},
      ids,regions,1,pressure,binding),RangeError)
    assert.throws(()=>handContact(frame,regions,ids,1,pressure,
      {...binding,sides:Uint8Array.of(3,0,1)}),RangeError)
    assert.deepEqual(positions,tip)
    assert.deepEqual(pressure,before)
  }
})

test('palm binds the open mesh once, ignores a curled finger, and releases on a new frame',()=>{
  const body={jointNames:['hand_l','index_01_l','pinky_01_l','index_03_l'],triangles:[0,1,2,0,2,3,0,1,4]}
  const restPositions=Float64Array.of(-.02,.02,-.016,-.02,.06,-.016,.02,.06,-.016,.02,.02,-.016,
    0,.04,-.019,0,.04,-.013)
  const restJoints=Float64Array.of(0,0,0,.030,.080,0,-.030,.080,0,0,.080,-.03)
  const skin={offsets:[0,1,2,3,4,5],jointIds:[0,0,0,0,3,0]}
  const ids={hand_l:0,index_01_l:1,pinky_01_l:2,index_03_l:3,side:['l','l','l','l','l','r']}
  const bind=createPalmContact(body,{restJoints,restPositions,skin},ids,{arms:[5],hands:[0,1,2,3,4]})
  for(const offsets of [[0,1,2],[0,1,2,3,6]]){
    assert.throws(()=>createPalmContact(body,{restJoints,restPositions,skin:{...skin,offsets}},
      ids,{arms:[5],hands:[0,1,2,3,4]}),RangeError)
  }
  const frame={positions:restPositions.slice(),joints:restJoints.slice()}
  const pressure=new Float64Array(6)
  bind(frame,1,pressure)
  assert.ok(Math.abs(pressure[5]-.75)<1e-10)
  assert.ok(Math.abs(frame.positions[17]+.016)<1e-10)
  assert.equal(restPositions[17],-.013)
  pressure.fill(0)
  frame.positions[17]=-.021
  bind(frame,1,pressure)
  assert.equal(pressure[5],0)
  assert.equal(frame.positions[17],-.021)
  // An invalid host packet must leave destination buffers unchanged.
  const {slots}=bindHandContacts(ids)
  assert.throws(()=>invoke(engine.humanoit_palm_apply,1,input(Int32Array,slots),
    input(Uint32Array,[5,1,1,1,999]),input(Float64Array,restJoints),
    inOut(Float64Array,frame.positions),inOut(Float64Array,pressure)),RangeError)
  assert.equal(frame.positions[17],-.021)
})

test('fitted stiffness uses the lower triangle, retains array identity and rejects a bad pivot',()=>{
  const a=Float64Array.of(4,999,2,10),b=[6,12]
  assert.equal(factor(a,2),a)
  assert.deepEqual([...a],[2,999,1,3])
  assert.equal(substitute(a,b),b)
  assert.deepEqual(b,[1,1])
  assert.deepEqual(substitute(a,[8,4]),[2,0])
  const bad=[1,0,2,1]
  assert.throws(()=>factor(bad,2),/pivot/)
  assert.deepEqual(bad,[1,0,2,1])
  assert.throws(()=>substitute(a,[1]),/dimensions/)
  assert.throws(()=>factor([NaN],1),/pivot/)
})
