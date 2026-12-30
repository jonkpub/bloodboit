import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Quaternion,Vector3} from 'three'
import {fitSole,footAxis} from '../../src/dynamics/sole-samples.js'
import {createPadContact,createContactStep,patches} from '../../src/dynamics/pad-contact.js'
import {createPlantarField,motionPadInputs} from '../../src/dynamics/plantar.js'
import {footLinks,solveArch,archEnergy,fittedHeads} from '../../src/dynamics/arch-load.js'
import {footsieSprings,loadToeSupport} from '../../src/dynamics/toe-spring.js'
import {archFoot} from '../../src/extremities/arch-foot.js'

const near=(u,v,eps=1e-10)=>assert.ok(Math.abs(u-v)<=eps,`${u} vs ${v}`)

function foot(){
  const names=['bigtoe','indextoe','middletoe','ringtoe','littletoe']
  const jointNames=['foot_l','ball_l']
  const points=[],joints=[.14,.08,0,.14,.025,.14],triangles=[]
  for(const [d,name] of names.entries()){
    const x=.10+.02*d,z=.139-.005*d
    jointNames.push(name+'_01_l',name+'_02_l')
    joints.push(x,.016,z,x,.009,.18)
    points.push(x-.005,.001,.182, x+.005,.001,.182, x,.003,.201)
    triangles.push(3*d,3*d+1,3*d+2)
  }
  const anchor=Float64Array.from(points)
  const body={anchor,jointNames,triangles}
  const rest={positions:anchor.slice(),joints}
  const leg={ids:{foot:0,ball:1},map:points.slice(0,15).map((_,i)=>i),basis:{out:new Vector3(1,0,0)}}
  return {body,rest,leg}
}

test('each fitted toe transmits only its own load and an empty foot has no contacts',()=>{
  const {body,rest,leg}=foot()
  const sample=fitSole(body,rest,leg,0)
  const first=sample(rest)
  assert.deepEqual(first.patches.map(p=>p.name),['hallux','secondToe','thirdToe','fourthToe','fifthToe'])
  first.patches.forEach(({x},i)=>near(x,.1+.02*i))
  for(let j=0;j<9;j+=3)rest.positions[j+1]+=.025
  const next=sample(rest)
  near(next.patches[0].y-first.patches[0].y,.025)
  near(next.floor,.001)
  assert.deepEqual(next.patches.slice(1),first.patches.slice(1))
  const empty=fitSole(body,rest,{...leg,map:[]},0)(rest)
  assert.equal(empty.floor,Infinity)
  assert.deepEqual(empty.patches,[])
  assert.throws(()=>fitSole({...body,triangles:[0,1,15]},rest,leg,0),RangeError)
  assert.throws(()=>sample({...rest,positions:rest.positions.slice(3)}),RangeError)
})

test('incomplete toe maps use two forefoot cells for the entire foot',()=>{
  const {body,rest,leg}=foot()
  const reduced={...body,jointNames:body.jointNames.slice(0,-1)}
  const sample=fitSole(reduced,rest,leg,0)
  const {patches}=sample(rest)
  assert.deepEqual(patches.map(p=>p.name),['hallux','secondToe'])
  near(patches[1].x,.16)
  assert.ok(patches.every(p=>p.k>0&&Number.isFinite(p.x)))
  assert.throws(()=>fitSole(body,rest,{...leg,map:[0,0]},0),RangeError)
})

test('rolled ankles retain the vertical component and fall back to the bind axis at toe-off',()=>{
  const {rest,leg}=foot()
  rest.rotations=[0,0,0,1]
  const axis=footAxis(rest,leg,1)
  const pose=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),Math.PI/2)
  const v=axis({rotations:pose.toArray()})
  near(v[0],0);near(v[1],-1);near(v[2],0)
  const vertical=axis({joints:[0,.12,0,0,0,0]})
  near(vertical[0],-1)
  near(axis({joints:[0,.12,0,.2,0,0]})[2],-1)
})

function sole(){
  const rest=Float32Array.of(.11,0,0, .09,.005,0, .13,.005,0)
  const regions=Object.fromEntries(patches.map(name=>[name,[]]))
  regions.heel=[0,3,6]
  return {rest,regions,side:'left',freedom:Float32Array.of(1,1,1)}
}

test('contact binds the sampled surface once; an unloading heel drops pressure before strain',()=>{
  const surface=sole(),apply=createContactStep([surface])
  let binds=0,samples=0
  const frame={surface,positions:surface.rest.slice(),pressure:new Float32Array(3),bind(){binds++}}
  const sample=name=>{assert.equal(name,'left');samples++;return frame}
  const digits={left:{padResponse:100,heelSoftness:100}}
  apply(sample,{left:0,digits})
  assert.equal(samples,0)
  apply(sample,{left:.7,digits})
  assert.ok(frame.pressure[0]>0)
  frame.positions.set(surface.rest)
  apply(sample,{left:0,digits,previousLoad:{left:.7}})
  assert.ok(frame.pressure.every(v=>v===0))
  assert.notDeepEqual(frame.positions,surface.rest)
  assert.equal(binds,2)
  const solve=createPadContact(surface)
  assert.throws(()=>solve({...frame,surface:sole()},digits.left,{share:.5}),/different surface/)
  const bad={...frame,positions:frame.positions.slice(1)}
  const before=bad.positions.slice()
  assert.throws(()=>solve(bad,digits.left,{share:.5}),RangeError)
  assert.deepEqual(bad.positions,before)
  assert.equal(binds,2)
})

test('standalone plantar pressure preserves earlier marks; inactive controls preserve the pose object',()=>{
  const surface=sole(),p=surface.rest.slice(),press=Float32Array.of(.98,.97,.99)
  const field=createPlantarField(surface.rest,patches.map(k=>surface.regions[k]),surface.freedom)
  const report=field(p,press,{padResponse:65},{share:.21})
  assert.equal(report.length,11)
  near(report[0].pressure,.42)
  assert.equal(report[8].gap,Infinity)
  assert.deepEqual(press,Float32Array.of(.98,.97,.99))
  const pose={left:{bigtoeIp:0},right:{toeCurl:26}}
  assert.equal(motionPadInputs({padResponse:0},pose),pose)
  assert.deepEqual(motionPadInputs({right:{padResponse:40}},pose).left,pose.left)
  assert.throws(()=>createPlantarField(p,[[0,0]],surface.freedom),RangeError)
})

test('arch equilibrium honors fitted head centres, local pad heights and restraint edits',()=>{
  const {body,rest}=foot()
  const footView=archFoot(body,rest,0),{model}=footView
  near(model.head[0].x,-.04)
  assert.equal(fittedHeads(model.head,model.span),model.head)
  assert.equal(fittedHeads(model.head.slice().reverse(),model.span),undefined)
  assert.equal(model.bones.length,12)
  assert.deepEqual(footView.deform(solveArch(model,[0,0,0,0,0]).links),footView.restMesh)
  const loads=[62,45,26,22,16]
  const a=solveArch(model,loads)
  assert.ok(a.residual<1e-6)
  model.pads[0].z+=.008
  model.ties.find(t=>t.name==='plantar1').free*=.92
  const b=solveArch(model,loads)
  assert.notDeepEqual(a.q,b.q)
  near(b.potential,archEnergy(model,loads,1,b.q).potential)
  assert.notDeepEqual(footView.deform(b.links),footView.restMesh)
  assert.deepEqual(rest.positions,body.anchor)
  model.bones[1].turns[0][0]=1000
  assert.throws(()=>solveArch(model,loads),RangeError)
  assert.throws(()=>footLinks({span:.14,width:.1,height:.08,heads:[]}))
})

test('measured support keeps its buffer, samples unlocked toes and wraps on fractional seeks',()=>{
  const count=7,n=24*count,values=new Float32Array(2*n+2)
  const meta={version:1,fps:24,stride:6,count,length:values.byteLength,
    left:['f4',4,n],right:['f4',4*n+4,n],preset:{adipose:5}}
  for(let i=1;i<2*n;i+=6)values.set([.5,0,.021,.009,0,0],i)
  const support=loadToeSupport(meta,values.buffer)
  assert.equal(support.left.buffer,values.buffer)
  assert.equal(support.right.byteOffset,4+4*n)
  assert.equal(support.preset.adipose,1)
  const times=[]
  const play=footsieSprings(t=>{
    times.push(t)
    return {feet:{left:new Float32Array(90)}}
  },{left:{toeSpring:90,indextoeIp:0}},support)
  assert.deepEqual(times,Array.from({length:count},(_,i)=>i/24))
  const a=play(-.5/240,'left')
  assert.equal(a.indextoeIp,undefined)
  assert.ok(a.bigtoeIp>0&&a.ringtoeMtp>0)
  const b=play((count*10-.5)/240,'left')
  for(const key in a)near(a[key],b[key])
  assert.deepEqual(play(20,'right'),{})
  assert.throws(()=>loadToeSupport({...meta,left:['f4',2,n]},values.buffer),/Invalid/)
  assert.throws(()=>loadToeSupport({...meta,count:0},values.buffer),/Invalid/)
  assert.throws(()=>play(Infinity,'left'),RangeError)
  assert.deepEqual(play(-.5/240,'left'),a)
})
