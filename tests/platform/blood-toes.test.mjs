import assert from 'node:assert/strict'
import {test} from 'node:test'
import {fixture} from '../extremities/toe-fixture.mjs'
import {airToes,freeToeBends,keepAirToes,motionToeInputs} from '../../src/dynamics/air-toes.js'
import {applyToeGaps} from '../../src/extremities/foot-shape-gaps.js'
import {localNormals} from '../../src/extremities/local-normals.js'
import {createToeRelax,manualSprings} from '../../src/extremities/relax.js'
import {springProfile} from '../../src/dynamics/toe-spring.js'
import {gapPatch,skinGap} from '../../src/extremities/foot-shape-distance.js'
import {normals} from '../../src/math/mesh.js'

// Two separated pads in the same plane. The free hallux would enter
// its locked neighbor unless the shared travel limit shortens the bend.
function crossing(Type=Float32Array,delta=0){
  const jointNames=['ball_l','bigtoe_01_l','bigtoe_02_l','indextoe_01_l','indextoe_02_l']
  const joints=Type.from([.08,.06,0,.10,.06,0,.12,.06,0,.10,.058,0,.12,.058,0])
  const rotations=Type.from(jointNames.flatMap(()=>[0,0,0,1]))
  const positions=Type.from([.131,.0600,0,.14,.0600,0,.137,.0608,0,
    .131,.0579+delta,0,.14,.0579+delta,0,.137,.0588+delta,0])
  const skin={jointIds:[2,2,2,4,4,4],offsets:[0,1,2,3,4,5,6],weights:[1,1,1,1,1,1]}
  const body={jointNames,triangles:[0,1,2,3,4,5],anchor:positions.slice()}
  const model={positions,joints,rotations,skin,restPositions:positions.slice(),
    restJoints:joints.slice(),restRotations:rotations.slice(),normals:normals(positions,body.triangles)}
  const spring=springProfile({toeSpring:100,restCurl:100,indextoeIp:0},'left')
  const p=gapPatch([0,3,6],[0,1,2]),q=gapPatch([9,12,15],[0,1,2])
  const gap=frame=>skinGap(p(frame.positions),q(frame.positions),{x:1,y:0,z:0},0).distance
  return {body,model,spring,gap}
}

test('lift shares clearance across the chain and preserves the locked nail bed on reverse seeks',()=>{
  for(const Type of [Float32Array,Float64Array]){
    const {body,model,spring,gap}=crossing(Type)
    const before=structuredClone(model),run=createToeRelax(body,model)
    assert.equal(gap(run(model,'left',1,{spring,load:.5})),0)
    const profile={spring,load:.5,inspect:true},pose={}
    const first=run(model,'left',1,profile,pose)
    assert.ok(gap(first)>.000065&&gap(first)<.00008)
    assert.equal(pose.bigtoeIp,3.80078125)
    assert.equal(pose.indextoeIp,undefined)
    assert.deepEqual(first.positions.slice(9),model.positions.slice(9))
    assert.equal(first.skinMatrices,null)
    assert.equal(first.localTRS,null)
    const expected=first.positions.slice()
    assert.equal(run(model,'left',0,profile),model)
    run(model,'left',.45,profile)
    const replay=run(model,'left',1,profile)
    for(const field of ['positions','normals','joints','rotations'])assert.equal(replay[field],first[field])
    assert.deepEqual(replay.positions,expected)
    assert.deepEqual(model,before)
  }
})

test('already touching pads can release while a spent hinge cannot buy extra base extension',()=>{
  const {body,model,spring,gap}=crossing(Float64Array,.0014)
  const run=createToeRelax(body,model),pose={}
  assert.equal(gap(model),0)
  const freed=run(model,'left',1,{spring,load:.5,inspect:true},pose)
  assert.equal(pose.bigtoeIp,7)
  assert.ok(gap(freed)>.0005)
  const spent={spring,load:.5,floor:.06,applied:{bigtoeMtp:9,bigtoeIp:7}}
  const record={}
  const held=run(model,'left',1,spent,record)
  assert.deepEqual(held.positions,model.positions)
  assert.deepEqual(held.rotations,model.rotations)
  assert.ok(!record.bigtoeIp&&!record.bigtoeMtp)
})

test('manual springs share the plantar clearance of a web sample and retain the skin palette',()=>{
  const {body,model}=fixture()
  const rest={positions:model.restPositions,joints:model.restJoints,rotations:model.restRotations}
  const index=4,start=model.skin.offsets[index]
  model.skin.weights[start]=.6
  model.skin.weights.splice(start+1,0,.4)
  model.skin.jointIds.splice(start+1,0,4)
  for(let j=index+1;j<model.skin.offsets.length;j++)model.skin.offsets[j]++
  model.skinMatrices=Float32Array.of(1,2,3)
  const shift=model.positions[13]-.0003
  for(const a of [model.positions,model.joints])for(let i=1;i<a.length;i+=3)a[i]-=shift
  const before=model.positions.slice(),run=manualSprings(body)
  const digits={toeSpring:95,left:{ringtoeIp:0},right:{toeSpring:0}}
  const out=run(model,rest,digits)
  assert.ok(out.springPose.left.indextoeIp>0)
  assert.equal(out.springPose.left.ringtoeIp,undefined)
  assert.equal(out.springPose.right,undefined)
  assert.equal(model.springPose,undefined)
  for(const k of ['positions','joints','rotations','normals','skinMatrices'])assert.equal(out[k],model[k])
  assert.ok(out.positions[13]>=-1e-8)
  assert.deepEqual(out.positions.slice(75),before.slice(75))
  const retained={...model,localTRS:{}}
  assert.equal(run(retained,rest,digits),retained)
})

test('airborne planning respects planted offsets, changing locks and frames with no geometry',()=>{
  const {body,model}=fixture()
  body.anchor=model.positions.slice()
  const digits={left:{relax:{enabled:true}},right:{}}
  const apply=airToes(body,model,digits)
  for(const skipped of [{seated:true},{baked:true},{airToes:true}])assert.equal(apply(skipped),skipped)
  const both=apply({...model,planted:true})
  assert.equal(both.airToes,true)
  assert.deepEqual(both.airToePose,{})
  assert.equal(both.positions,model.positions)
  const raised=structuredClone(model)
  raised.planted=true
  for(const array of [raised.positions,raised.joints])
    for(let i=0;i<array.length;i+=3)if(array[i]>0)array[i+1]+=.08
  const first=apply(raised,true)
  assert.ok(first.airToePose.left.middletoeIp>0)
  digits.left.middletoeIp=0
  assert.equal(apply(raised,true).airToePose.left.middletoeIp,undefined)
  assert.equal(apply(first,true),first)
  assert.throws(()=>apply({...raised,positions:raised.positions.subarray(3)}),/different mesh/)
})

test('free and keep edit only the affected channels without replacing existing objects',()=>{
  const digits={left:{relax:{enabled:true}},right:{middletoeIp:0},middletoeIp:17,toeLift:9,thumbIp:4}
  const {left,right}=digits,angles={middletoe_02_l:[2,3,11]},channel=angles.middletoe_02_l
  freeToeBends(digits,'left')
  assert.equal(digits.left,left)
  assert.equal(digits.right,right)
  assert.equal(right.middletoeIp,0)
  assert.equal(right.toeLift,9)
  assert.equal(digits.thumbIp,4)
  assert.equal(motionToeInputs(digits,true),undefined)
  assert.equal(motionToeInputs(digits).left.relax.curl.length,5)
  keepAirToes({digits,angles},{left:{middletoeMtp:3,middletoeIp:7,middletoeDip:5}})
  assert.equal(angles.middletoe_02_l,channel)
  assert.deepEqual(channel,[2,3,4])
  assert.deepEqual(angles.middletoe_01_l,[0,0,3])
  assert.equal(left.middletoeDip,5)
  assert.deepEqual(right,{middletoeIp:0,toeLift:9})
})

test('regional shading keeps authored neighbors and rejects invalid topology before writeback',()=>{
  const triangles=[0,1,2,2,1,3]
  const points=Float64Array.of(0,0,0,1,0,0,0,1,0,1,1,1)
  const expected=normals(points,triangles)
  const shade=localNormals(4,triangles,[[{i:0},{i:0}]])
  const held=new Float32Array(12).fill(.25)
  shade(points,held,held)
  assert.deepEqual(held.slice(0,9),expected.slice(0,9))
  assert.deepEqual(held.slice(9),Float32Array.of(.25,.25,.25))
  assert.throws(()=>localNormals(4,[0,1,4],[[{i:0}]]),RangeError)
  const before=held.slice()
  points[9]=NaN
  assert.throws(()=>shade(points,held,held),RangeError)
  assert.deepEqual(held,before)
})

test('malformed bindings fail before committing skin, joint or angle edits',()=>{
  const {body,model,spring}=crossing()
  const run=createToeRelax(body,model)
  const original=structuredClone(model)
  const record={old:true}
  assert.throws(()=>run(model,'left',1,{spring:{...spring,rest:[1,2]}},record),RangeError)
  assert.deepEqual(model,original)
  assert.deepEqual(record,{old:true})
  const site={vertices:[{k:0,parts:[[1,.87]]},{k:0,parts:[[2,.94]]}],joints:[]}
  assert.throws(()=>applyToeGaps(site,{toeGapScale:20},model.positions,model.joints,
    {x:1,y:0,z:0},body.triangles),RangeError)
  assert.deepEqual(model,original)
  model.skin.offsets[3]=1
  assert.throws(()=>createToeRelax(body,model)(model,'left',1,{},record),RangeError)
  assert.deepEqual(record,{old:true})
})
