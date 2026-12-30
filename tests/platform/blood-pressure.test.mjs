// All fixtures are synthetic and exercise the editor's compiled WASM.
import assert from 'node:assert/strict'
import test from 'node:test'
import {Vector3} from 'three'
import {engine,collect,input,inOut,invoke,output} from '../../src/blood.js'
import {normals,topology} from '../../src/math/mesh.js'
import {createPatch,finishPatch,reconstruct,refreshContactNormals} from '../../src/dynamics/refine.js'
import {createPressure,ringSteps} from '../../src/dynamics/pressure.js'
import {createPressurePreview} from '../../src/dynamics/loads.js'

function sheet(){
  const anchor=Float32Array.of(0,0,0,.031,0,.002,.03,.021,.005,0,.02,-.0001)
  const triangles=Uint32Array.of(0,1,2,2,3,0)
  return {anchor,triangles,baseIndex:triangles.slice(),indices:Uint32Array.from(triangles,(_,i)=>i),
    topology:topology(4,triangles)}
}

test('welded refinement shares positions across a UV cut after the caller reuses its mask',()=>{
  const body=sheet(),patch=createPatch(body)
  const scratch=Uint8Array.of(1,1,1,1),first=patch(scratch)
  assert.equal(first.count,25)
  assert.equal(first,patch(scratch.slice()))
  scratch.fill(0)
  const uv=first.uvLayout()
  assert.equal(first.uvLayout(),uv)
  assert.equal(uv.base,6)
  assert.equal(uv.weld.length,30)
  assert.equal(uv.parents.length,48)
  assert.equal(uv.index.length,first.triangles.length)
  for(const [i,id] of uv.index.entries())assert.equal(uv.weld[id],first.triangles[i])
  const clear=patch(scratch)
  assert.notEqual(first,clear)
  assert.equal(clear.count,4)
  assert.deepEqual(clear.triangles,body.triangles)
  assert.equal(patch(scratch),clear)
  assert.deepEqual(first.mask,Uint8Array.of(1,1,1,1))
})

test('both subdivision levels round coordinates and boundary normals at each float store',()=>{
  const body=sheet(),positions=Float64Array.from(body.anchor)
  const frame={positions,normals:normals(positions,body.triangles,new Float64Array(12))}
  const mask=Uint8Array.of(1,1,1,1),patch=createPatch(body)(mask)
  reconstruct(patch,positions,frame.normals,[.37,1,.398,.83])
  assert.deepEqual(patch.positions.slice(12,15),Float32Array.of(.01549178455,-.00000524485176,.001071318635))
  assert.deepEqual(patch.weights.slice(4,9),Float32Array.of(.37,.398,.37,.37,.37))
  patch.positions[2]+=.003
  const coarse=frame.normals
  finishPatch(patch,frame,body,mask)
  assert.equal(frame.refinement,patch)
  assert.equal(frame.positions,positions)
  assert.equal(frame.normals,coarse)
  assert.equal(positions[2],patch.positions[2])
  assert.deepEqual(patch.normals.slice(12,15),Float32Array.of(-.03509213775,-.09709578007,.99465620518))
  assert.deepEqual(coarse.slice(0,3),Float64Array.from(Float32Array.of(-.0147769833,.08174582571,.99654364586)))
})

test('invalid patch topology and cyclic parents fail before any host buffer changes',()=>{
  const body=sheet(),mask=Uint8Array.of(1,1,1,1)
  assert.throws(()=>createPatch(body,3),RangeError)
  assert.throws(()=>createPatch(body)(mask.slice(1)),RangeError)
  for(const triangles of [[0,1],[5,2,3]]){
    assert.throws(()=>createPatch({...body,triangles})(mask),RangeError)
  }
  const seam=createPatch({...body,baseIndex:[0,1,2,2,3,4]})(mask)
  assert.throws(()=>seam.uvLayout(),RangeError)
  const region=createPatch(body)(mask)
  region.parents[0]=region.base
  assert.throws(()=>reconstruct(region,body.anchor,body.anchor,mask),RangeError)
  assert.ok(region.positions.every(v=>v===0))
  const frame={positions:body.anchor.slice(),normals:new Float32Array(12).fill(9)}
  const truncated={offsets:[0,1,1,1,1],neighbors:[2]}
  assert.throws(()=>refreshContactNormals(frame,{...body,topology:truncated},mask),RangeError)
  assert.deepEqual(mask,Uint8Array.of(1,1,1,1))
  assert.ok(frame.normals.every(v=>v===9))
})

function fitted(){
  const body=sheet(),ids={zone:Array(4).fill('legs'),side:Array(4).fill('l'),thigh_l:0,calf_l:1,foot_l:2}
  const solve=createPressure(body,ids,{legs:[0,1,2,3],feet:[]},{restPositions:body.anchor})
  const run=tools=>{
    const positions=body.anchor.slice(),before=normals(positions,body.triangles)
    const frame={positions,normals:before,joints:[.015,-.08,0,.015,.10,0,.015,.28,0]}
    const pressure=new Float32Array(4),guides=solve(frame,tools,()=>1,pressure)
    assert.equal(frame.positions,positions)
    assert.equal(frame.normals,before)
    return {...frame,pressure,guides}
  }
  return {run,solve,body}
}
const band={id:'strap',side:'left',region:'legs',plane:{level:.01,x:0,z:.02},
  load:.25,limit:.006,half:.016,bulge:25,recovery:150}

test('a lifted band recovers from its previous response and seeks clear the history',()=>{
  const {run,solve}=fitted()
  const seen=[]
  function wear(time,weight){
    return run({garments:[band],contactTime:time,pressureMap:true,contactAt(id,side,p){
      assert.equal(id,'strap');assert.equal(side,'l');seen.push(p.clone());return weight
    }})
  }
  const held=wear(120,1)
  assert.equal(seen.length,4)
  assert.ok(held.garmentPressure[0].peak>.004)
  assert.ok(held.pressure.every(v=>v>.6&&v<=1))
  const easing=wear(135,0)
  assert.equal(held.refinement,easing.refinement)
  assert.ok(easing.garmentPressure[0].peak<held.garmentPressure[0].peak)
  assert.ok(easing.garmentPressure[0].peak>0)
  assert.equal(solve.recovering(),true)
  const seek=wear(12,0)
  assert.equal(solve.recovering(),false)
  assert.equal(seek.garmentPressure[0].peak,0)
  assert.ok(seek.pressure.every(v=>v===0))
  assert.equal(wear(28,NaN).garmentPressure[0].peak,held.garmentPressure[0].peak)
  solve.reset()
  assert.equal(wear(29,0).garmentPressure[0].peak,0)
})

test('drafted edges keep recovery with changing touch and release it on a new cut',()=>{
  const {body,run,solve}=fitted()
  const pin=i=>({triangle:[0,1,2],...new Vector3().fromArray(body.anchor,i*3),touch:1})
  const a=pin(0),b=pin(2),edges=[{a,b,load:1}]
  const load=(time,path)=>run({garments:[{...band,region:null,plane:null}],
    contactTime:time,elasticEdges:()=>path})
  assert.ok(load(0,edges).garmentPressure[0].peak>0)
  a.touch=b.touch=0
  const relaxing=load(16,edges)
  assert.equal(relaxing.garmentPressure[0].side,'edge')
  assert.ok(relaxing.garmentPressure[0].peak>0)
  assert.ok(solve.recovering())
  assert.equal(load(32,edges.slice()).garmentPressure,undefined)
  assert.ok(!solve.recovering())
  a.triangle=[0,1,99]
  assert.throws(()=>load(48,edges.slice()),RangeError)
})

test('tear callbacks visit refined material points in order and overlapping relief uses the highest rise',()=>{
  const {run}=fitted(),center=new Vector3(.015,.01,0)
  const hits=[]
  const tear={id:'hole',side:'l',center,width:.06,length:.06,region:'legs',limit:.0015,
    sample(p){hits.push(p.clone());return p.x>0&&p.x<.03?.8:0}}
  const result=run({patches:[tear,{...tear,id:'overlap',sample:()=>.3}]})
  assert.equal(hits.length,result.refinement.count)
  assert.equal(hits[4].x,Math.fround((hits[0].x+hits[1].x)/2))
  assert.equal(hits[4].y,0)
  assert.equal(result.garmentPressure[0].rise,Math.fround(.0015*.8))
  assert.equal(result.garmentPressure[1].rise,Math.fround(.0015*.3))
  assert.ok(result.pressure.every(v=>v===0))
})

test('broad grips share travel, follow an existing patch and drop inactive sources',()=>{
  const {run,solve,body}=fitted()
  const grip={id:'seam',key:'a',region:'legs',center:new Vector3(),radius:.10,side:'l',
    vector:[.42,0,0],grip:1,attached:()=>1}
  const patches=[grip,{...grip,key:'b'}]
  const first=run({patches,contactTime:0})
  assert.equal(first.refinement,undefined)
  assert.equal(first.garmentPressure.length,2)
  assert.ok(Math.abs(first.positions[0]-body.anchor[0]-.008)<1e-8)
  assert.ok(solve.retained())
  const region=run({garments:[band],patches,contactTime:15}).refinement
  const releasing=run({garments:[band],contactTime:30})
  assert.equal(releasing.refinement,region)
  assert.ok(releasing.garmentPressure[1].travel>0)
  assert.ok(solve.recovering())
  run({activeSources:new Set(),contactTime:45})
  assert.ok(!solve.retained())
  assert.ok(!solve.recovering())
})

test('ring and balanced probe guides follow the reconstructed surface under broad support',()=>{
  const {run}=fitted()
  const ring={key:'thigh_l',width:23,t:.5,depth:3,tilt:7}
  const probe={vertex:1,depth:3,radius:18,balance:true}
  const supportPlane={mode:'wall',inward:[0,0,-1],point:[0,0,0],radius:90,offset:4}
  const only=run({ring,probe})
  const all=run({ring,probe,supportPlane})
  assert.equal(all.refinement,only.refinement)
  assert.equal(all.guides.bands[0].loop.length,3*ringSteps)
  assert.ok(all.guides.bands[0].loop.every(Number.isFinite))
  assert.equal(all.guides.probe.peak,.003)
  assert.ok(all.pressure.some(v=>v>0))
  assert.notDeepEqual(all.positions,only.positions)
  assert.throws(()=>run({probe:{...probe,vertex:4}}),RangeError)
})

test('invalid plans, malformed history and non-finite load previews cannot partially update a frame',()=>{
  const doubles=a=>input(Float64Array,a),uint=a=>input(Uint32Array,a),byte=a=>input(Uint8Array,a)
  const coords=Float32Array.of(.1,.2,.3),p=coords.slice(),mask=Uint8Array.of(0)
  const preview=createPressurePreview()
  preview.begin(p)[0]=Infinity
  assert.throws(()=>preview.display(p,[],new Float32Array(1)),RangeError)
  const bad=[0,0,1,3,1,.001,...Array(17).fill(1),1]
  assert.throws(()=>invoke(engine.humanoit_pressure_apply,doubles(bad),uint([]),uint([]),doubles([0,0,1]),
    inOut(Float64Array,p),inOut(Float64Array,[0]),inOut(Uint8Array,mask),
    output(Float64Array,new Float64Array(11+3*ringSteps)),1),RangeError)
  const data=new TextEncoder().encode('{"garments":[],"patches":[]}')
  const history=[1,1,0,-1,-1,1,0,0,0,1,9,.5]
  assert.throws(()=>collect(engine.humanoit_load_queries,Uint32Array,1,byte(data),byte([3]),doubles(p),
    doubles([]),doubles([1,1,1,1,1]),doubles([]),doubles(history),inOut(Uint8Array,mask),
    inOut(Float64Array,[0])),RangeError)
  assert.deepEqual(p,coords)
  assert.equal(mask[0],0)
})

test('duplicate band IDs and invalid callback results cannot advance the pressure frame',()=>{
  const {run,solve}=fitted()
  assert.throws(()=>run({garments:[band,{...band}]}),RangeError)
  const grip={id:'grip',key:'a',region:'legs',center:new Vector3(),radius:.1,side:'l',
    vector:[.005,0,0],grip:1}
  const start=run({patches:[grip],contactTime:30})
  assert.equal(start.refinement,undefined)
  assert.ok(solve.retained())
  assert.throws(()=>run({patches:[{...grip,attached:()=>NaN}],contactTime:150}),RangeError)
  assert.ok(solve.retained())
  const valid=run({contactTime:46})
  const control=fitted()
  control.run({patches:[grip],contactTime:30})
  const expected=control.run({contactTime:46})
  assert.deepEqual(valid.garmentPressure,expected.garmentPressure)
  assert.deepEqual(valid.positions,expected.positions)
  assert.ok(solve.recovering())
})

test('a rejected normal update leaves the patch, fitted buffers and spring history intact',()=>{
  const body=sheet()
  const solve=createPressure(body,{zone:Array(4).fill('legs'),side:Array(4).fill('l')},{},{})
  const press=new Float32Array(4),frame={positions:body.anchor.slice(),normals:normals(body.anchor,body.triangles)}
  const grip={id:'g',key:'b',region:'legs',center:new Vector3(),radius:.1,side:'l',vector:[.01,0,0],grip:1}
  const untouched=structuredClone(frame)
  const graph=body.topology
  body.topology={offsets:[0,1,1,1,1],neighbors:[5]}
  // Bind the invalid graph so that failure follows the displacement pass.
  const bad=createPressure(body,{zone:Array(4).fill('legs'),side:Array(4).fill('l')},{},{})
  const tools={garments:[band],patches:[grip],pressureMap:true,contactTime:10}
  assert.throws(()=>bad(frame,tools,()=>1,press),RangeError)
  assert.deepEqual(frame,untouched)
  assert.deepEqual(press,new Float32Array(4))
  assert.ok(!bad.retained())
  body.topology=graph
  solve(frame,tools,()=>1,press)
  assert.ok(frame.refinement&&solve.retained())
  assert.ok(press.some(v=>v>0))
})
