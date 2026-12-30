import test from 'node:test'
import assert from 'node:assert/strict'
import {engine,input,output,invoke,request} from '../../src/blood.js'
import {bindBody,carrySettings,bodyMomentum,centredMomentum,proximalLoads,
  rootDriver,linkMomentum,sumWrench} from '../../src/dynamics/body-momentum.js'
import {groundSupport} from '../../src/dynamics/support-wrench.js'
import {normalSupport} from '../../src/dynamics/support-impulse.js'
import {makePressureField} from '../../src/dynamics/traction.js'

const close=(x,y,epsilon=1e-8)=>assert.ok(Math.abs(x-y)<epsilon,`${x} vs ${y}`)
const xyz=(got,want)=>want.forEach((x,i)=>close(got[i],x))

// The rig reuses its buffers. History must survive joint edits, changing
// loads, reverse seeks, and samples taken on opposite sides of an edit.
function rig(){
  const names=['neck_01','head'],joints=[0,1.45,0,0,1.6,0]
  for(const side of ['r','l'])for(const [key,x,y,z] of [
    ['upperarm',.2,1.3,0],['lowerarm',.3,1,0],['hand',.3,.83,0],['middle_01',.3,.74,0],
    ['thigh',.1,.9,0],['calf',.1,.47,0],['foot',.1,.08,0],['ball',.1,.02,.15]
  ]){
    names.push(key+'_'+side)
    joints.push(side==='l'?x:-x,y,z)
  }
  const points=Float64Array.from(joints)
  const sample=bindBody({jointNames:names},{joints:points})
  return {sample,points,names}
}

test('fitted momentum keeps rigid radii and differentiates at the middle key',()=>{
  const {sample,points,names}=rig()
  const first=sample(points),p=structuredClone(first)
  const settings={mass:62,...carrySettings({carriedMass:8,carryForward:0})}
  const a=bodyMomentum(first,0,settings)
  function at(t,last){
    const pose=sample(points.map((v,i)=>v+(i%3===1?t*t:0)))
    return bodyMomentum(pose,t,settings,last)
  }
  const b=at(.025,a),c=at(.04,b)
  assert.equal(centredMomentum(b,a),a)
  const mid=centredMomentum(c,b)
  close(mid.duration,.02)
  close(mid.time,.025)
  xyz(mid.centre,b.centre)
  xyz(mid.force,[0,70*11.81,0])
  xyz(mid.moment,[0,0,0])
  assert.equal(mid.links.at(-1).name,'cargo')
  close(mid.links.reduce((sum,x)=>sum+x.m,0),70)
  assert.equal(bodyMomentum(first,.06,{mass:60},c).dt,0)
  assert.equal(at(-.2,c).dt,0)
  assert.equal(at(.2,c).dt,0)
  points[3*names.indexOf('hand_l')]+=.01
  const after=sample(points)
  assert.deepEqual(first,p)
  assert.deepEqual(after.links.map(l=>l.r),p.links.map(l=>l.r))
  assert.notDeepEqual(after.links,p.links)
  points[8]=NaN
  assert.equal(sample(points),undefined)
  assert.equal(sample(points.slice(0,-4)),undefined)
  assert.equal(sample(new Float64Array(points.length)),undefined)
  assert.equal(bindBody({jointNames:names.slice(1)},{joints:points}),undefined)
})

test('impulse, foot contact and proximal loads agree through flight and landing',()=>{
  const {sample,points}=rig()
  const pose=sample(points)
  const soles=[1,-1].map(s=>({floor:0,patches:[-.04,.04].map((z,id)=>({id,k:1,x:s*.1,y:0,z}))}))
  let last,impulse,support
  for(let i=0;i<96;i++){
    const raw=bodyMomentum(pose,i/60,{},last)
    const body=centredMomentum(raw,last)
    const contact=[[1,1],[1,0],[0,0],[0,1]][Math.floor(i/6)%4]
    impulse=normalSupport(body,contact,9.81,impulse)
    assert.equal(impulse.speed,body.speed)
    const previous=support
    support=groundSupport(body,soles,contact,.5,previous,impulse.normal)
    const {contacts,applied,residual,driver,transfer}=support
    for(let j=0;j<2;j++)if(!contact[j])assert.deepEqual(contacts[j],[])
    if(!contact.some(Boolean))assert.equal(support.cop,undefined)
    for(const key of ['force','moment'])xyz(applied[key].map((x,j)=>x+residual[key][j]),body[key])
    assert.deepEqual(transfer,proximalLoads(body,contacts))
    assert.deepEqual(driver,rootDriver(body,transfer.pelvis,previous?.driver))
    last=raw
  }
})

test('standalone link inertia, couple summation and pressure preserve caller storage',()=>{
  const before=linkMomentum([0,0,0],[0,1,0],2,.4,0,0,0)
  const step=linkMomentum([.02,0,0],[1,0,0],2,.4,9.81,.02,.02,before)
  xyz(step.v,[1,0,0]);xyz(step.accel,[50,0,0])
  xyz(step.force,[100,19.62,0]);xyz(step.spin,[0,0,-1000])
  xyz(sumWrench([step],[.02,0,0]).moment,step.spin)
  const pressure=makePressureField(),p=Float32Array.of(0,0,0,1,0,0,0,0,1)
  const dest=new Float32Array(3)
  assert.equal(pressure(p,[0,1,2],[1,0,0],dest),dest)
  assert.ok(dest.some(v=>v>0))
  const saved=dest.slice()
  assert.throws(()=>pressure(p,[0,1,3],[1,0,0],dest),RangeError)
  assert.deepEqual(dest,saved)
  assert.throws(()=>pressure(p,[0,1,2],[NaN,0,0],dest),RangeError)
  assert.deepEqual(dest,saved)
})

test('reject invalid support packets and truncated motion buffers without changing the output',()=>{
  const {sample,points}=rig()
  const body=bodyMomentum(sample(points),0,{})
  const sole={patches:[],floor:0}
  const args={body,soles:[sole,sole],contact:[1,1],friction:.5}
  for(const changes of [{body:{...body,links:[]}},{body:{...body,turn:[1]}},
    {soles:[sole]},{contact:[1.2,0]},{friction:-.1},{total:-1}]){
    assert.throws(()=>request('dynamics.ground_support',{...args,...changes}),/Invalid engine request/)
  }
  assert.throws(()=>request('dynamics.normal_support',{
    speed:[0,0,0],dt:.03,mass:58,gravity:9.81,vertical:2,contact:[1,0],
    prior:{speed:[0,0],deficit:0,discarded:0,slew:0,normal:0}
  }),/Invalid engine request/)
  const take=s=>input(Float64Array,s)
  const pose=new Float64Array(168),params=[0,70,9.81,0,0,0,0]
  const out=new Float64Array(209).fill(-5)
  for(const [p,c,h] of [[pose.slice(1),params,[]],[pose,params.slice(1),[]],
    [pose,params,[0,0]],[pose,params.with(3,1),[]],[pose,params.with(1,NaN),[]]]){
    assert.throws(()=>invoke(engine.humanoit_body_momentum,take(p),take(c),take(h),output(Float64Array,out)),RangeError)
    assert.ok(out.every(v=>v===-5))
  }
})
