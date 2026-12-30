import assert from 'node:assert/strict'
import {test} from 'node:test'
import {calfFixture} from '../fixtures/calf.mjs'
import {engine,input,inOut,invoke,output} from '../../src/blood.js'
import {lowerLeg} from '../../src/extremities/lower-leg.js'
import {calfAnatomy} from '../../src/dynamics/calf-anatomy.js'
import {buildCage} from '../../src/dynamics/calf-cage.js'
import {bindContact} from '../../src/dynamics/calf-contact.js'
import {calfMechanics} from '../../src/dynamics/calf-mechanics.js'
import {projectCalf} from '../../src/dynamics/calf-projection.js'
import {calfReplay,calfSolid} from '../../src/dynamics/calf-solid.js'
import {calfStudy} from '../../src/dynamics/calf-study.js'
import {seatProbe} from '../../src/dynamics/calf-surface-contact.js'
import {applyCalfVolume} from '../../src/dynamics/moving-calf.js'
import {regionalDrive,tissueActivity} from '../../src/dynamics/tissue-activity.js'
import {solve} from '../../src/dynamics/tissue-basis.js'

test('a missing head stays silent and a passive belly still carries strain',()=>{
  const belly={ratio:.9,activation:0,slack:.025,fibre:.09}
  const state=tissueActivity({fibres:[null,{ratio:1,activation:1,belly}]})
  assert.deepEqual(state.activation,new Float64Array(8))
  assert.equal(state.strain[0],0)
  assert.ok(state.strain[1]>0)
  const nodes=[{weights:[.6,.4]},{weights:[1]}]
  const first=regionalDrive(nodes,state)
  nodes[0].weights[1]=.7
  assert.equal(regionalDrive(nodes,state).strain[0],.7*state.strain[1])
  assert.deepEqual(first.strain,Float64Array.of(.4*state.strain[1],0))
})

test('overlapping Float32 loads share each rounded update, including after reusing a factor',()=>{
  const original=Float32Array.of(2,5,3)
  const a=original.slice(),expected=original.slice()
  const b=Float32Array.of(1,2,3,4),v=b.slice()
  for(const reuse of [false,true]){
    const columns=[b.subarray(0,3),b.subarray(1),b.subarray(0,3)]
    for(let i=0;i<3;i++){
      if(!reuse)expected[i]=1/Math.sqrt(expected[i])
      for(const k of [0,1,0])v[i+k]*=expected[i]
    }
    for(let i=2;i>=0;i--)for(const k of [0,1,0])v[i+k]*=expected[i]
    assert.equal(solve(a,3,1,columns,reuse),true)
    assert.deepEqual(a,expected)
    assert.deepEqual(b,v)
  }
  const band=Float64Array.of(4,-1),rhs=Float64Array.of(6,8)
  assert.equal(solve(band,2,1,[rhs]),false)
  assert.deepEqual(band,Float64Array.of(.5,-1))
  assert.deepEqual(rhs,Float64Array.of(3,8))
})

test('contact shear follows material keys when samples change order',()=>{
  const points=[0,1].map(i=>({k:21+3*i,p:[i*.01,-.002,0],area:.0001,ids:[0,3,6,9],w:[1-i,i,0,0]}))
  const plane={a:[0,0,0],normal:[0,1,0],friction:.45,delta:[.0002,0,0]}
  function solve(points,previous){
    const model=bindContact(points,12,null,[plane],previous)
    const g=new Float64Array(13),contact={}
    const x=new Float64Array(13)
    x[3]=.0001
    const energy=model.energy(x,g,contact)
    assert.ok(energy>0&&contact.peak>0)
    assert.equal(contact.patches[0].size,2)
    return {contact,g}
  }
  const one=solve(points)
  const copy=structuredClone(one)
  const two=solve(points,one),rev=solve(points.slice().reverse(),one)
  assert.deepEqual(one,copy)
  assert.deepEqual(two.g,rev.g)
  assert.deepEqual(two.contact.patches,rev.contact.patches)
  assert.ok(Math.abs(two.g[0])>0)
  assert.throws(()=>bindContact([{...points[0],ids:[0,4,6,9]}],12,null,[plane]),RangeError)
})

test('invalid binding and seating packets never commit partial geometry',()=>{
  const p=Float32Array.of(-.01,0,0,.01,0,0,0,.01,0)
  const before=p.slice()
  assert.throws(()=>seatProbe(p,[0,3,6,0,3,9],[0,.001,.001],.006),RangeError)
  assert.deepEqual(p,before)
  const f=a=>input(Float64Array,a),values=Float64Array.of(5,7)
  const axes=[1,0,0,0,1,0,0,0,1]
  const row=k=>[k,...Array(8).fill(0),1,...Array(7).fill(0)]
  assert.throws(()=>invoke(engine.humanoit_fitted_anatomy,f([9,3,...row(0),...row(9)]),
    f(axes),f([.1,0,0]),inOut(Float64Array,p)),RangeError)
  assert.deepEqual(p,before)
  assert.throws(()=>invoke(engine.humanoit_study_measure,input(Uint32Array,[0,1]),f(p),f(p),
    f([]),f([1,0,0]),output(Float64Array,values)),RangeError)
  assert.deepEqual(values,Float64Array.of(5,7))
})

test('surface-only modes transfer independently and reproduce a fitted solid',()=>{
  const {body,rest}=calfFixture()
  const leg=lowerLeg(body,rest,0)
  const {shape,finish}=calfReplay(leg)
  const basis=projectCalf(buildCage(structuredClone(shape)),true)
  const buffers=basis.modes.map(m=>m.buffer)
  assert.equal(new Set(buffers).size,basis.n)
  const owned=structuredClone(basis,{transfer:buffers})
  assert.ok(buffers.every(b=>b.byteLength===0))
  const replay=finish(owned)
  const field=calfSolid(leg)
  const drive={solid0:.0003,solid1:-.0002}
  function edits(model){
    for(const p of leg.points)p.lift=p.dx=p.dy=p.dz=0
    model.displace(drive)
    return leg.points.flatMap(p=>[p.lift,p.dx,p.dy,p.dz])
  }
  const fromWorker=edits(replay)
  assert.ok(fromWorker.some(v=>v!==0))
  assert.deepEqual(fromWorker,edits(field))
  assert.equal(finish(null),null)
})

test('press, replay and undo preserve the unpressed history and bound point identities',()=>{
  const {body,rest,frame}=calfFixture()
  const leg=lowerLeg(body,rest,1)
  const refs=leg.points.slice()
  const {space}=leg.sample(frame,[1,1])
  const q=leg.points.find(p=>p.b<-.9&&Math.abs(p.t-.63)<.05)
  leg.volumeField=calfSolid(leg,{sides:10,rows:8})
  const settings={calfVolume:true,calfProbe:{vertex:q.k/3,depth:.002}}
  const state={drive:{anterior:.2,gastro:.3,soleus:.2,lateral:.1},glide:.001}
  const positions=frame.positions.slice()
  const run=(p,motion,gain=1)=>applyCalfVolume(leg,state,space,p,{settings,time:0,...motion},1,gain,1)
  run(positions,{})
  assert.ok(state.volume.unpressed&&state.volume.cover.contact)
  assert.ok(Math.abs(state.volume.cover.volume)<1e-9)
  const recorded=structuredClone(state.volume)
  const replay=frame.positions.slice()
  run(replay,{previous:[null,state],replay:true})
  assert.deepEqual(replay,positions)
  run(positions,{undo:true},-1)
  assert.deepEqual(structuredClone(state.volume),recorded)
  assert.ok(positions.every((v,i)=>Math.abs(v-frame.positions[i])<1e-7))
  assert.ok(leg.points.every((p,i)=>p===refs[i]))
})

test('mechanics ignores another owner and supports an explicit zero load and injected motor',()=>{
  const {body,rest,frame}=calfFixture()
  const pose=structuredClone(frame)
  const a=calfMechanics(body,rest,'left',{sides:8,rows:6})
  const b=calfMechanics(body,rest,'right',{sides:10,rows:8})
  const initial=a.solve(frame,{time:0,iterations:8})
  const options={time:.02,cop:0,vertical:0,iterations:8,actuator:initial.ankle,acceleration:[0,0,0]}
  const got=b.solve(frame,options,initial)
  assert.equal(got.force,0)
  assert.equal(got.arm,0)
  assert.equal(got.ankle,initial.ankle)
  assert.deepEqual(got.tissue,b.solve(frame,options).tissue)
  assert.deepEqual(frame,pose)
})

test('anatomy rebinding keeps the same part buffers and leaves rigid parts alone',()=>{
  const {body,rest,frame}=calfFixture()
  const leg=lowerLeg(body,rest,0)
  const model=calfAnatomy(body,rest,'left',leg)
  const refs=model.parts.map(p=>p.positions)
  for(const sides of [8,12]){
    const fit=calfMechanics(body,rest,'left',{sides,rows:6})
    const state={...fit.solve(frame,{iterations:8}),source:frame}
    state.tissue.displacement.fill(0)
    model.update(state,true)
    const before=refs.map(p=>p.slice())
    state.tissue.displacement.fill(.002)
    model.update(state,true)
    let changed=0
    for(const [i,part] of model.parts.entries()){
      assert.equal(part.positions,refs[i])
      if(part.kind==='bone')assert.deepEqual(part.positions,before[i])
      else if(part.positions.some((v,k)=>v!==before[i][k]))changed++
    }
    assert.ok(changed>0)
  }
})

test('the pressure study settles changing force and resets on a seek',()=>{
  const {body,rest,frame}=calfFixture()
  const study=calfStudy({body,rest,side:'right',digits:{},sample:()=>frame})
  const opts={mode:'press',brace:23,height:63,force:6,mass:72}
  const one=study.at(opts,0)
  const two=study.at({...opts,force:11},1,true)
  assert.ok(two.indent>one.indent&&two.tissue.minJ>.05)
  assert.ok(Math.abs(two.tissue.contact.force-11)<.05)
  assert.ok(two.tissue.steps<=116)
  const again=study.at(opts,0,true)
  assert.equal(again.before,frame.positions)
  assert.deepEqual(again.positions,one.positions)
})
