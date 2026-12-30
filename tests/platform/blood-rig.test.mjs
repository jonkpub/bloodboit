import assert from 'node:assert/strict'
import test from 'node:test'
import {Bone,BufferGeometry,Matrix4,Vector3} from 'three'
import {HEAD,LIDS,LASH} from '../../src/head/archive.js'
import {joinedWeights} from '../../src/rig/weight-rows.js'
import {multiWeightLayout} from '../../src/rig/multi.js'
import {motionMetric,reduceSamples} from '../../src/rig/fit-weights.js'
import {factorSkin,facialTransfer} from '../../src/rig/transfer.js'

function near(a,b,epsilon=1e-12){
  assert.ok(Math.abs(a-b)<epsilon,`${a} differs from ${b}`)
}

function binding(){
  const bones=Array.from({length:7},()=>new Bone())
  bones[0].add(bones[1],bones[6])
  bones[1].add(bones[2],bones[3],bones[4])
  bones[4].add(bones[5])
  const map=Int32Array.of(1,2,3,4,5,6)
  const face={
    mask:new Float32Array(HEAD).fill(1),
    skinOffsets:new Uint32Array(LIDS+LASH+1).fill(7,1),
    skinIds:Uint16Array.of(2,0,1,4,2,3,5),
    skinWeights:Float64Array.of(.15,.1,.2,.1,.25,.15,.05)
  }
  const skin={
    offsets:Uint32Array.from({length:HEAD+1},(_,i)=>i?i+1:0),
    jointIds:new Uint16Array(HEAD+1).fill(1),
    weights:new Float64Array(HEAD+1).fill(1)
  }
  skin.jointIds[1]=0;skin.weights[0]=.4;skin.weights[1]=.6
  const join=()=>joinedWeights(2,1,map,face,skin)
  return {bones,face,skin,map,join}
}

test('a welded face keeps full weights while the editable four-weight row is reduced',()=>{
  const {join,face}=binding()
  face.mask[0]=.5
  const joined=join(),top=joined.influences(0)
  assert.deepEqual(joined.full[0].map(([id])=>id),[0,1,3,2,4,5,6])
  assert.equal(joined.trimmed,1)
  near(top.reduce((s,[,w])=>s+w,0),1)
  near(joined.full[0][0][1],.33)
  near(joined.full[0][2][1],.2)
  top[0][1]=1
  near(joined.full[0][0][1],.33)
  assert.equal(joined.influences(0),top)
  assert.equal(joined.trimmed,1)
  assert.deepEqual(joined.influences(HEAD),[[1,1]])
})

test('multiple GLB weight sets preserve each ancestor budget, including deep facial descendants',()=>{
  const {bones,join,skin}=binding()
  const {rows:weightRows,influences}=join()
  const mapping=new Map([['Head',Int32Array.of(0,-1)]])
  const rig={count:2,bones,weightRows,influences,mapping}
  const layout=multiWeightLayout(rig,{baseIndex:[0,1]},{skin})
  const g=new BufferGeometry()
  layout.apply(g,'Head')
  assert.equal(layout.sets,2)
  const row=layout.face(0)
  assert.equal(layout.maximum,6)
  assert.deepEqual(row.map(([k])=>k),[0,3,2,4,6,5])
  near(row.filter(([k])=>k>1&&k<6).reduce((s,[,w])=>s+w,0),.4)
  near(row.filter(([k])=>k===0||k===6).reduce((s,[,w])=>s+w,0),.6)
  const {skinIndex,skinWeight,joints_1,weights_1}=g.attributes
  assert.deepEqual([...skinIndex.array],[0,3,2,4,1,0,0,0])
  assert.deepEqual([...joints_1.array],[6,5,0,0,0,0,0,0])
  near(skinWeight.getX(0),.55,1e-7)
  near(weights_1.getY(0),.4*.1/.85,1e-7)
  assert.equal(skinWeight.getX(1),1)
  bones[5].parent=bones[5]
  assert.throws(()=>multiWeightLayout(rig,{},{skin}),RangeError)
})

test('empty bindings use body weights; malformed runs and missing joints fail before export',()=>{
  const {join,face,map}=binding()
  face.skinOffsets.fill(0)
  delete face.skinIds
  delete face.skinWeights
  assert.deepEqual(join().influences(0),[[0,.6],[1,.4]])
  face.skinOffsets.fill(1,1)
  assert.throws(join,RangeError)
  face.skinOffsets.fill(0)
  map[1]=-1
  assert.throws(join,RangeError)
})

test('independent sparse solvers survive interleaved clips and refuse an invalid solve',()=>{
  const matrix=Float64Array.of(4,.5,.5,2)
  const a=factorSkin(matrix,2),b=factorSkin([1],1)
  const rhs=Float64Array.of(1,2,3,4,5,6)
  const x=a(rhs.slice())
  const y=b([3,2,1])
  near(y[1],2/1.023)
  assert.deepEqual(a(rhs.slice()),x)
  for(let i=0;i<3;i++){
    near((4*1.003+.02)*x[i]+.5*x[i+3],rhs[i])
    near(.5*x[i]+(2*1.003+.02)*x[i+3],rhs[i+3])
  }
  assert.deepEqual([...matrix],[4,.5,.5,2])
  assert.throws(()=>a(new Float64Array(3)),RangeError)
  assert.throws(()=>factorSkin([-1],1),/singular/)
  assert.throws(()=>factorSkin([],2049),RangeError)
})

test('recorded facial transfer moves only the unshared joint and limits each correction to 8 mm',()=>{
  const positions=new Float32Array(3*(LIDS+LASH))
  for(const [id,x,y] of [[9958,.08,1.73],[15954,-.08,1.73],[2949,0,1.78],[2970,0,1.67]])
    positions.set([x,y,0],3*id)
  const anchor=positions.slice(0,3*HEAD)
  const model={positions,head:{anchor,teeth:[],eyeLeft:[],eyeRight:[],lashes:[]}}
  const body={anchor,head:{previewPose:()=>(raw,out=positions.slice())=>{
    out.set(positions)
    out[0]=raw[0]*.03
    out[1]=raw[0]*.04
    return out
  }}}
  const rig={bones:[{},{}],count:1,influences:id=>id===0?[[1,1]]:[[0,1]],
    space:{root:new Matrix4(),model:new Matrix4(),faceEnd:HEAD},
    skeleton:{boneInverses:[new Matrix4(),new Matrix4()]}}
  const transfer=facialTransfer(rig,body,model)
  const world=[new Matrix4(),new Matrix4()],delta=[new Vector3(1,2,3),new Vector3()]
  transfer([0],world,delta)
  assert.equal(delta[1].length(),0)
  transfer([1],world,delta)
  assert.deepEqual(delta[0].toArray(),[1,2,3])
  near(delta[1].x,.0048)
  near(delta[1].y,.0064)
  near(delta[1].length(),.008)
  delta[1].set(0,0,0)
  world[1].makeTranslation(positions[0]+Math.fround(.03),Math.fround(.04),0)
  transfer([1],world,delta)
  assert.equal(delta[1].length(),0)
})

test('motion fitting crosses block boundaries and keeps the same live influence arrays',async()=>{
  const vertices=4100,count=2
  const bones=[new Bone(),new Bone()]
  bones[0].add(bones[1])
  const positions=new Float32Array(3*vertices),samples=new Float32Array(positions.length*count)
  const palette=new Float32Array(2*count*12)
  const active=[0,4095,4096,4099]
  const offsets=new Uint32Array(vertices+1),ids=[],weights=[]
  const cache=new Map()
  for(let i=0;i<vertices;i++){
    if(active.includes(i)){
      ids.push(0,1);weights.push(.6,.4)
      samples[6*i]=10
      samples[6*i+4]=5
    }else{ids.push(0);weights.push(1)}
    offsets[i+1]=ids.length
  }
  const rig={bones,count:1,weightRows:{offsets,jointIds:ids,weights},influences(id){
    if(!cache.has(id))cache.set(id,active.includes(id)?[[0,.6],[1,.4]]:[[0,1]])
    return cache.get(id)
  }}
  const original=rig.influences(4096)
  palette[27]=20
  palette[43]=10
  const skin={offsets:Uint32Array.from({length:HEAD+1},(_,i)=>i),jointIds:new Uint32Array(HEAD),
    weights:new Float32Array(HEAD).fill(1)}
  const metric=motionMetric({...rig,bodyRows:[]},{positions:new Float32Array(3*HEAD),skin},[new Float64Array(12)])
  const progress=[]
  const result=await reduceSamples(rig,positions,samples,palette,count,{fit:1,lambda:0,metric,
    progress:t=>progress.push(t)})
  assert.deepEqual(result,{changed:4,omitted:0})
  assert.deepEqual(progress,[.4,.4+.6*4096/vertices])
  assert.equal(rig.influences(4096),original)
  for(const id of active){
    near(rig.influences(id)[0][1],.5)
    near(rig.influences(id)[1][1],.5)
  }
  assert.deepEqual(rig.influences(4097),[[0,1]])
  const broken=palette.slice()
  broken[3]=NaN
  const copy=structuredClone(original)
  await assert.rejects(reduceSamples(rig,positions,samples,broken,count,{fit:1,lambda:1}),RangeError)
  assert.deepEqual(original,copy)
  await assert.rejects(reduceSamples(rig,positions,samples,palette,count,{fit:1,lambda:0,
    progress:t=>{if(t>.4)throw Error('Cancelled')}}),/Cancelled/)
  await assert.rejects(reduceSamples(rig,positions,samples,palette.subarray(1),count,{fit:1,lambda:1}),RangeError)
})

test('body reduction retains a small finger influence that moves independently',async()=>{
  const names=['index_01_l','index_metacarpal_l','hand_l','middle_01_l','index_02_l']
  const rig={count:names.length,bones:names.map(name=>({name})),bodyRows:[]}
  const offsets=new Uint32Array(HEAD+2)
  offsets[HEAD+1]=names.length
  const skin={offsets,jointIds:[0,1,2,3,4],weights:[.34,.27,.22,.12,.05]}
  const model={positions:new Float32Array((HEAD+1)*3),skin}
  const basis=Array.from({length:53},(_,i)=>{
    const matrix=new Float64Array(12*names.length)
    matrix[51]=i*.0004
    return matrix
  })
  const m=motionMetric(rig,model,basis)
  assert.equal(await m.body(),1)
  assert.equal(m.rows[HEAD].length,4)
  near(m.rows[HEAD].find(([k])=>k===4)[1],.05,.001)
  assert.throws(()=>motionMetric(rig,model,[new Float64Array(3)]),RangeError)
  assert.throws(()=>m.add(HEAD,[[6,1]],1,new Float64Array(1)),RangeError)
})
