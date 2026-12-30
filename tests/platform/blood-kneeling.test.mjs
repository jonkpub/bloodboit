import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Quaternion,Vector3} from 'three'
import {mannequin} from '../fixtures/mannequin.mjs'
import {syntheticTables} from '../fixtures/bloodshot.mjs'
import {engine,input,inOut,invoke,output} from '../../src/blood.js'
import {bindKneel,kneelPlan} from '../../src/dynamics/kneel-contact.js'
import {ankleBridge} from '../../src/extremities/ankle-bridge.js'
import {kneeFold,seatedCrease} from '../../src/extremities/knee-fold.js'
import {kneeArc,kneeSurface,patellaTravel} from '../../src/extremities/knee-surface.js'
import {lowerLeg} from '../../src/extremities/lower-leg.js'
import {heelSitSolver,seatedLimit} from '../../src/motion/heel-sit.js'

const values=a=>input(Float64Array,a)

function pair(Type){
  const anchor=[],p=[],triangles=[],joints=[],jointNames=[]
  for(const sign of [1,-1]){
    const side=sign>0?'l':'r'
    for(const [name,y] of [['thigh',.9],['calf',.48],['foot',.08]]){
      jointNames.push(`${name}_${side}`)
      joints.push(.1*sign,y,0)
    }
    for(const calf of [true,false]){
      const k=anchor.length/3
      for(const z of [-.16,-.22])for(const x of [.06,.15]){
        anchor.push(sign*x,calf?.24:.68,0)
        p.push(sign*x,calf?.115:.09,z)
      }
      triangles.push(k,k+1,k+2,k+1,k+3,k+2)
    }
  }
  const body={anchor:Type.from(anchor),triangles,jointNames}
  const rest={positions:body.anchor,joints:Type.from(joints),calfPadding:[.7,.12]}
  const frame={positions:Type.from(p),joints:rest.joints,seatMask:new Float32Array(p.length/3).fill(.6)}
  return {body,rest,frame}
}

test('paired support agrees with individual calf and heel probes and commits each mask once',()=>{
  for(const Type of [Float32Array,Float64Array]){
    const {body,rest,frame}=pair(Type)
    const before=structuredClone(frame)
    const plans=['l','r'].map(side=>kneelPlan(body,rest,side))
    const control=[400,1.1,.5,1.8],result=new Float64Array(4)
    const run=apply=>invoke(engine.humanoit_seat_contact,values(plans[0]),values(plans[1]),values(frame.joints),
      values(control),2+(apply?1:0)+(Type===Float32Array?4:0),
      inOut(Float64Array,frame.positions),inOut(Float64Array,frame.seatMask),output(Float64Array,result))
    run(false)
    assert.deepEqual(frame,before)
    assert.ok(result[0]>0&&result[1]===0)
    assert.equal(result[2],400-result[0])
    const expected=structuredClone(frame)
    expected.seatMask.fill(0)
    const sides=['l','r'].map((side,i)=>bindKneel(body,rest,side)(expected,control[1],true,true,control[i+2]))
    assert.ok(sides[1].calf>sides[0].calf)
    assert.equal(result[0],sides[0].calf+sides[1].calf)
    run(true)
    assert.deepEqual(frame,expected)
    for(const i of [0,8])assert.ok(frame.seatMask[i]>0&&frame.seatMask[i+4]===0)
    assert.deepEqual(rest.joints,before.joints)
  }
})

test('a bad second plan, truncated positions or a missing joint cannot leave a partial contact',()=>{
  const {body,rest,frame}=pair(Float64Array),before=structuredClone(frame)
  const [left,right]=['l','r'].map(side=>kneelPlan(body,rest,side))
  const result=new Float64Array(4).fill(8)
  right[right.length-1]=right[0]
  assert.throws(()=>invoke(engine.humanoit_seat_contact,values(left),values(right),values(frame.joints),
    values([300,1,1,1]),1,inOut(Float64Array,frame.positions),inOut(Float64Array,frame.seatMask),
    output(Float64Array,result)),RangeError)
  assert.deepEqual(result,new Float64Array(4).fill(8))
  const solve=bindKneel(body,rest,'l')
  assert.throws(()=>solve({...frame,positions:frame.positions.subarray(3)},1,true),RangeError)
  assert.throws(()=>solve(frame,0,true),RangeError)
  assert.throws(()=>bindKneel({...body,jointNames:[]},rest,'l'),RangeError)
  assert.deepEqual(frame,before)
})

test('the seating limit samples the far stop first and retains the last supported angle',()=>{
  const probes=[]
  const limit=seatedLimit(375,a=>{probes.push(a);return Math.max(0,(a-130)*25)})
  assert.equal(probes.length,16)
  assert.deepEqual(probes.slice(0,3),[164,127,145.5])
  assert.ok(limit<=145&&145-limit<74/32768)
  probes.length=0
  assert.equal(seatedLimit(0,a=>{probes.push(a);return 0}),164)
  assert.deepEqual(probes,[164])
  assert.throws(()=>seatedLimit(300,()=>Infinity),RangeError)
})

test('the full sitting pose reuses calibration until a material or load changes',async()=>{
  const hook=syntheticTables()
  try{
    const {createPoser}=await import('../../src/posing/index.js')
    const {body,rest,skin}=mannequin()
    const real=createPoser({...body,...skin,poseSkin:null})
    const project={dynamics:{},digits:{left:{calfStiffness:-50},right:{}}}
    let calls=0
    const capture=heelSitSolver(body,{rest},project,(...args)=>{calls++;return real(...args)})
    const run=lower=>{
      calls=0
      const d=new Float64Array(9*body.jointNames.length)
      const frame=capture({lower},rest,d,{correctives:false,clearance:false})
      capture.contact(frame)
      assert.equal(frame.digits,project.digits)
      assert.ok(frame.footsie&&frame.airToes)
      assert.deepEqual(frame.footLoads,[0,0])
      assert.ok(!frame.footPressure.some(Boolean))
      assert.ok(frame.kneel.remaining>=0&&frame.kneel.angle<=164)
      return {d,p:frame.positions.slice(),mask:frame.seatMask.slice(),kneel:frame.kneel}
    }
    const first=run(1)
    assert.ok(calls>1)
    assert.equal(run(0).kneel.angle,90)
    assert.equal(calls,1)
    assert.deepEqual(run(1),first)
    project.digits.left.calfStiffness=0
    run(.75)
    assert.ok(calls>1)
    project.dynamics.weight=40
    assert.ok(run(1).kneel.weight<first.kneel.weight)
    assert.ok(calls>1)
  }finally{hook.deregister()}
})

test('a deep swing has independent undo data and heel sitting keeps the null correction marker',()=>{
  const {body,rest}=mannequin(),leg=lowerLeg(body,rest,0)
  const fold=kneeFold(body,rest,leg,0)
  const straight=structuredClone(rest)
  assert.equal(fold(straight,1),undefined)
  assert.deepEqual(straight.positions,rest.positions)
  const create=()=>{
    const f=structuredClone(rest)
    f.joints.set([.09,.79,-.12],leg.ids.foot*3)
    return f
  }
  const frame=create(),delta=fold(frame,1)
  assert.ok(delta instanceof Float32Array&&delta.length>0)
  const stored=delta.slice()
  const seat=create()
  seat.kneel={angle:145};seat.footsie=true
  assert.equal(fold(seat,1),null)
  assert.deepEqual(delta,stored)
  for(let j=0;j<delta.length;j+=4)for(let i=0;i<3;i++){
    const k=delta[j]+i
    assert.ok(Math.abs(frame.positions[k]+delta[j+1+i]-rest.positions[k])<1e-7)
  }
  assert.throws(()=>seatedCrease({...body,triangles:[0,1,body.anchor.length]}),RangeError)
  assert.equal(ankleBridge(null,rest),undefined)
  assert.equal(ankleBridge({...leg,map:[]},rest),undefined)
})

test('the knee guide honors a loaded pressure mask and rejects a truncated one before changing positions',()=>{
  const {body,rest}=mannequin(),leg=lowerLeg(body,rest,1)
  const apply=kneeSurface(body,rest,leg,1)
  const frame=structuredClone(rest)
  const q=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/2)
  for(const points of [frame.positions,frame.joints])for(let i=0;i<points.length;i+=3){
    new Vector3().fromArray(points,i).applyQuaternion(q).toArray(points,i)
    points[i+1]+=.061
  }
  for(let i=0;i<frame.rotations.length;i+=4)q.toArray(frame.rotations,i)
  frame.kneel={weight:620}
  const p=frame.positions.slice(),pressure=new Float32Array(p.length/3).fill(.2)
  assert.throws(()=>apply(frame,1,[0,0],1,pressure.subarray(1)),RangeError)
  assert.deepEqual(frame.positions,p)
  const held=apply(frame,1,[0,0],1,pressure)
  assert.ok(held.length>0)
  assert.deepEqual(frame.positions,p)
  pressure.fill(0)
  frame.footsie=true
  assert.equal(apply(frame,1,[0,0],1,pressure),null)
  assert.ok(frame.positions.some((v,k)=>v!==p[k]))
  assert.equal(patellaTravel,.48)
  assert.ok(kneeArc(2.8,.4).outward>kneeArc(.2,.4).outward)
})
