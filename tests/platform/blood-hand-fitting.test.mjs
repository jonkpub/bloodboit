// Only synthetic bodies and drawings. Exercises the same bindings used by
// a loaded character without reading any installed character tables.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Color} from 'three'
import {request} from '../../src/blood.js'
import {digitPose} from '../../src/extremities/captured-toes.js'
import {handTone} from '../../src/extremities/hand-color.js'
import {handSkinGLSL} from '../../src/extremities/hand-skin.js'
import {handVeinGLSL,handVeinRoutes} from '../../src/extremities/hand-veins.js'
import {handTrace,handProfile} from '../../src/app/auto-align/drawing-hand-profile.js'
import {facingMask,armOverlap} from '../../src/app/auto-align/drawing-hand-mask.js'
import {crossedFaces} from '../../src/app/auto-align/drawing-intersections.js'
import {silhouette,improvesOutline} from '../../src/app/auto-align/silhouette.js'
import {step,folded} from '../../src/precision/solve/step.js'

test('capture keeps the source rest and joint conventions; malformed observations are rejected',()=>{
  const plan=request('handdetail.capture_plan',{has_rest:true})
  assert.equal(plan.use_source_rest,true)
  assert.equal(plan.pose,'a')
  assert.equal(plan.ground,false)
  assert.equal(plan.correctives,true)
  const q=new Float64Array(30)
  q[8]=10;q[10]=-15;q[15]=22;q[23]=8
  const digits=digitPose(q)
  assert.equal(digits.ballFlex,10)
  assert.ok(Math.abs(digits.toeCurl-5.8)<1e-12)
  assert.equal(digits.metatarsalFan,1.6)
  assert.equal(digits.littletoeSpread,8*.59)
  assert.throws(()=>digitPose(q.subarray(0,29)))
  assert.throws(()=>request('handdetail.hand_tone',{r:0,g:0,b:null}))
})

test('veins share their branch points and hand shaders and cuticle colors use the same response',()=>{
  assert.ok(handSkinGLSL.includes(handVeinGLSL.trim()))
  assert.ok(handSkinGLSL.includes('handUndertone'))
  const all=handVeinRoutes.flatMap(branch=>branch.points.map(([p])=>p))
  assert.ok(all.length>new Set(all).size)
  const color=new Color(.2,.3,.4)
  assert.equal(handTone(color,{lightness:100},0),color)
  assert.deepEqual(color.toArray(),[.4,.6,.8])
  assert.equal(handTone(color,{saturation:-100,cool:75},.8),color)
  assert.ok(color.toArray().every(Number.isFinite))
})

test('invalid scan grids return before sampling; invalid images and empty masks do not allocate a crop',()=>{
  let calls=0
  const view={pixel:512,placement:{height:1e-20,y:0},origin:{x:0,y:0},stature:2,
    cuts(){calls++;return []}}
  assert.equal(handTrace(view,1,2,.31,1),undefined)
  assert.equal(calls,0)
  view.ink={w:512,h:512,g:new Uint8Array(10),origin:view.origin,stature:2}
  assert.equal(handProfile(view,0,1,.83),undefined)
  view.mask={w:320,h:2**32,rows:[]}
  assert.equal(facingMask(view,{rows:[],tip:0},1),undefined)
  assert.equal(silhouette({inside:()=>true,ratio:1},[0,1,2],{cuts:[.3,.2]}),undefined)
})

test('arm silhouettes reuse source pixels and project the same vertices on each pose',()=>{
  const body={jointNames:['root','upperarm_l','wrist','other'],parents:[-1,0,1,0],
    vertexCount:5,offsets:[0,1,2,3,4,5],jointIds:[1,2,1,2,3],weights:[1,1,1,1,1],
    triangles:[0,1,2,0,2,3]}
  const visits=[]
  const view={mask:{w:64,h:64},placement:{x:0,y:0,height:1},
    pointFor:()=>(p,i)=>{visits.push(i);return {x:p[i*3],y:p[i*3+1]}}}
  const crop={width:64,height:64,top:0,left:0,pixels:new Uint8Array(4096).fill(1),bands:[32]}
  const compare=armOverlap(body,view,crop)
  const positions=[-.5,0,0,.5,0,0,.5,1,0,-.5,1,0]
  assert.deepEqual(compare({positions}),{score:1,regions:[1,1]})
  assert.deepEqual(compare({positions:positions.map((x,i)=>i%3===1?x*.5:x)}),
    {score:.5,regions:[0,1]})
  assert.deepEqual(visits,[0,1,2,3,0,1,2,3])
  body.parents[3]=3
  assert.equal(armOverlap(body,view,crop),undefined)
})

test('a fitting step compensates for limits and rejects a folded or self-intersecting surface',()=>{
  const params=[{lo:0,hi:.1},{lo:-1,hi:1}]
  const delta=step([[1,0],[1,1]],[1,.5],[0,0],params,.01)
  assert.equal(delta[0],.1)
  assert.ok(Math.abs(delta[1]-1.4/2.013)<1e-12)
  assert.throws(()=>step([[1],[1,1]],[1,.5],[0,0],params,.01),RangeError)
  assert.equal(improvesOutline([null,.7,.7],[null,.704,.699]),true)
  assert.equal(improvesOutline([.7,.7],[.8,.697]),false)
  const p=[0,0,0,1,0,0,0,1,0,.2,.2,-1,.2,.2,1,.8,.2,0]
  const body={triangles:[0,1,2,3,4,5],anchor:p}
  assert.equal(folded([0,1,2],p,[0,0,0,0,1,0,1,0,0]),true)
  assert.equal(folded([0,1,2],p,p),false)
  const visits=[]
  assert.equal(crossedFaces(body,p,(a,i)=>{visits.push(i);return a===p}),true)
  assert.deepEqual(visits,[0,9])
  assert.equal(crossedFaces(body,p,(_,i)=>i===0),false)
})
