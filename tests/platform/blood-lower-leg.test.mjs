import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Quaternion,Vector3,Vector4} from 'three'
import {calfFixture} from '../fixtures/calf.mjs'
import {collect,engine,input,inOut,invoke,output,request} from '../../src/blood.js'
import {applyLowerLeg,beforeLegIK,lowerLeg,motionLegInputs,shapeCalves} from '../../src/extremities/lower-leg.js'
import {createLowerLegAnatomy} from '../../src/extremities/lower-leg-anatomy.js'
import {calfLayout,contourInput} from '../../src/extremities/lower-leg-contours.js'
import {updateCalfRelief} from '../../src/extremities/calf-relief.js'
import {replayFit} from '../../src/app/calf-replay.js'

const values=a=>input(Float64Array,a)

test('control inheritance preserves unrelated channels and an explicit zero leaves the authored side idle',()=>{
  const base={left:{toeSpring:44},right:{toeSpring:37}}
  assert.strictEqual(motionLegInputs({calfStiffness:55},base),base)
  const digits={calfResponse:80,left:{calfResponse:0},right:{calfStiffness:110}}
  assert.deepEqual(motionLegInputs(digits,base),{left:{toeSpring:44},right:{toeSpring:37,calfResponse:80,calfStiffness:80}})
  assert.deepEqual(base,{left:{toeSpring:44},right:{toeSpring:37}})
  const {body,rest,frame}=calfFixture()
  const prior=frame.positions.slice()
  const states=applyLowerLeg(body,rest,frame,digits,[0,1],undefined,{time:0})
  assert.equal(states[0],undefined)
  assert.ok(states[1].drive.response>0)
  assert.notDeepEqual(frame.positions,prior)
  for(let k=0;k<prior.length;k+=3)if(body.anchor[k]>0){
    for(let i=k;i<k+3;i++)assert.equal(frame.positions[i],prior[i])
  }
})

test('the fitted binding watches the selected skin and joints across in-place edits',()=>{
  const {body,rest}=calfFixture()
  const left=lowerLeg(body,rest,0),right=lowerLeg(body,rest,1)
  const point=left.points.find(p=>p.t>.45)
  rest.positions[point.k]+=.0005
  assert.equal(left.current(rest),false)
  assert.strictEqual(lowerLeg(body,rest,1),right)
  const fresh=lowerLeg(body,rest,0)
  assert.notStrictEqual(fresh,left)
  assert.strictEqual(lowerLeg(body,rest,0),fresh)
  rest.rotations[4*fresh.ids.foot]=.012
  assert.notStrictEqual(lowerLeg(body,rest,0),fresh)
  assert.strictEqual(lowerLeg(body,rest,1),right)
})

test('the curved insertion seats on the moving heel and separate heads keep their activation and buffers',()=>{
  const {body,rest,frame}=calfFixture()
  const edit=shapeCalves(body,rest,[{calfMedialLength:75,soleusHeight:60,calfMass:40,calfFat:50},null])
  const parts=request('calf.inspector')
  const model=createLowerLegAnatomy(body,'left',edit,48)
  assert.equal(parts.length,19)
  assert.deepEqual(model.parts.slice(0,19).map(p=>p.label),parts.map(p=>p.label))
  const find=layer=>model.parts.find(p=>p.layer===layer)
  const m=find('medial'),l=find('lateral'),cord=find('achilles')
  const current=cord.positions,triangles=cord.indices,tex=cord.uv
  const drive={gastro:.7,soleus:.3,anterior:.2,achilles:.8,lateral:.35,medial:1,lateralHead:0,slide:0}
  frame.calfMotion=[{drive}]
  model.update(frame)
  assert.equal(m.activation,1)
  assert.equal(l.activation,0)
  assert.equal(cord.activation,.8)
  const heel=model.parts.find(p=>p.label.startsWith('Calcaneus'))
  const point=a=>new Vector3().fromArray(a,a.length-6)
  assert.ok(point(cord.positions).distanceTo(point(heel.positions))<1e-6)
  const before=current.slice()
  model.update(edit)
  assert.notDeepEqual(current,before)
  model.update(frame)
  assert.strictEqual(cord.uv,tex)
  assert.strictEqual(cord.indices,triangles)
  assert.strictEqual(cord.positions,current)
  assert.deepEqual(current,before)
  assert.ok(model.parts.every(p=>p.positions.every(Number.isFinite)))
  for(const part of model.parts){
    assert.ok(part.indices.every(i=>3*i<part.positions.length))
    if(part.uv)assert.equal(part.uv.length*3,part.positions.length*2)
  }
})

test('missing heel data keeps the schematic tendon and positional shin fallback usable',()=>{
  const {body,rest}=calfFixture()
  for(let k=1;k<rest.positions.length;k+=3)rest.positions[k]=Math.max(rest.positions[k],.079)
  delete rest.rotations
  const model=createLowerLegAnatomy(body,'right',rest,24)
  assert.equal(model.parts.length,19)
  model.update(rest)
  assert.ok(model.parts.find(p=>p.layer==='achilles').positions.every(Number.isFinite))
  const {delta,drive}=lowerLeg(body,rest,1).sample(rest)
  assert.deepEqual(delta,{medial:0,lateral:0})
  assert.equal(drive.slide,0)
  const original=calfFixture(),leg=lowerLeg(original.body,original.rest,0)
  const q=new Quaternion(),target=new Vector3()
  const space={ankle:leg.basis.ankle,up:leg.basis.up.clone().negate()}
  assert.strictEqual(leg.heel.locate({},space,target,q),target)
  assert.ok(Math.abs(q.length()-1)<1e-12)
  assert.ok(leg.basis.up.clone().applyQuaternion(q).distanceTo(space.up)<1e-12)
})

test('relief keeps the recorded response after padding changes and retains the shader vectors',()=>{
  const uniforms={}
  for(const name of ['calfForce','calfTravel','calfFit','calfSurface','calfContours']){
    const V=name==='calfTravel'||name==='calfContours'?Vector3:Vector4
    uniforms[name]={value:[new V(),new V()]}
  }
  const left=uniforms.calfForce.value[0]
  updateCalfRelief(uniforms,{rest:{calfPadding:[1,0]},digits:{calfResponse:25},calfMotion:[{
    drive:{response:.8,medial:.5,lateralHead:.25,soleus:0,achilles:1,slide:.3}
  }]})
  assert.strictEqual(uniforms.calfForce.value[0],left)
  assert.deepEqual(left.toArray(),[.4,.2,0,.8])
  assert.equal(uniforms.calfSurface.value[0].x,.8)
  assert.equal(uniforms.calfSurface.value[0].z,.3)
  updateCalfRelief(uniforms,{})
  assert.deepEqual(left.toArray(),[0,0,0,0])
})

test('replay reuses recorded volume coefficients and IK only writes the caller scratch',()=>{
  const {body,rest,frame}=calfFixture()
  const digits={left:{calfResponse:75,shinMuscles:12}},loads=[.8,.2]
  const source=structuredClone(frame)
  const states=applyLowerLeg(body,rest,frame,digits,loads,null,{time:0,settings:{calfVolume:true}})
  assert.ok(Number.isFinite(states[0].drive.solid0))
  const replay=applyLowerLeg(body,rest,source,digits,loads,null,{time:0,replay:true,previous:states})
  assert.strictEqual(replay[0],states[0])
  assert.deepEqual(source.positions,frame.positions)
  frame.calfMotion=states
  frame.footLoads=loads
  const authored=frame.positions.slice(),scratch=new Float32Array(authored.length)
  assert.strictEqual(beforeLegIK(body,rest,frame,digits,scratch),scratch)
  assert.deepEqual(frame.positions,authored)
  assert.notDeepEqual(scratch,authored)
  assert.strictEqual(beforeLegIK(body,rest,frame,{},scratch),frame.positions)
})

test('a replacement fit ignores late results and handles unreadable worker messages once',t=>{
  const saved=globalThis.Worker,jobs=[]
  t.after(()=>{if(saved)globalThis.Worker=saved;else delete globalThis.Worker})
  globalThis.Worker=class extends EventTarget{
    postMessage(){jobs.push(this)}
    terminate(){this.closed=true}
  }
  const {body,rest}=calfFixture()
  const left=lowerLeg(body,rest,0),right=lowerLeg(body,rest,1)
  let paints=0,completed=0
  const fit=replayFit(()=>paints++)
  assert.ok(fit.start(left,()=>assert.fail('old binding')))
  const accept=field=>{assert.ok(field?.keys.length);completed++}
  assert.ok(fit.start(right,accept))
  assert.ok(fit.start({...right},accept))
  assert.equal(jobs.length,2)
  assert.ok(jobs[0].closed)
  jobs[0].onmessage({data:null})
  assert.equal(paints,0)
  jobs[1].onmessage({data:{n:1,modes:[]}})
  jobs[1].dispatchEvent(new Event('messageerror'))
  assert.equal(completed,1)
  assert.equal(paints,1)
  assert.ok(jobs[1].closed)
  fit.cancel()
})

test('incomplete and misaligned leg packets leave the destination buffers untouched',()=>{
  const mesh=new Float64Array([1,2,3,4,5,6])
  const original=mesh.slice(),state=new Float64Array(16).fill(1)
  const sites=[0,1,0,1,0,.003,0,0,0,4,1,0,1,0,.003,0,0,0]
  assert.throws(()=>invoke(engine.humanoit_leg_displace,values(sites),values(state),6,inOut(Float64Array,mesh)),RangeError)
  assert.deepEqual(mesh,original)
  assert.throws(()=>invoke(engine.humanoit_undo_leg,values(mesh),values([0,3,2,1,6,0,0,1]),1,
    output(Float64Array,mesh)),RangeError)
  assert.deepEqual(mesh,original)
  const plan=collect(engine.humanoit_bind_inspector,Float64Array,8,values([]),48)
  plan[0]=NaN
  assert.throws(()=>invoke(engine.humanoit_inspector_mesh,values(plan),0,output(Float32Array,mesh),
    output(Uint32Array,new Uint32Array(1))),RangeError)
  assert.deepEqual(mesh,original)
  const contours=contourInput(calfLayout())
  const core=values([0,0,.04,.05,0,0,.05,.06])
  assert.throws(()=>collect(engine.humanoit_bind_fibres,Float64Array,8,core,0,contours,values([1.1,0,0])),RangeError)
  assert.throws(()=>collect(engine.humanoit_bind_leg_cover,Uint32Array,4,values([0,1,0]),
    input(Uint32Array,[0,1,0]),0),RangeError)
})
