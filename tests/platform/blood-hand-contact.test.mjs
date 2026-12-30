import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {request} from '../../src/blood.js'
import {animatedHand,handFile} from '../../src/hands/files.js'
import {player} from '../fixtures/shot-reference.mjs'

// Freeze a skinned key at its world coordinates independently of the
// generator. The portable player uses the palette's inverse transpose
// for normals, including the non-rigid blend near the CMC.
async function checkFrozen(parts,bytes,label){
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const meshes=[]
  scene.traverse(m=>{if(m.isMesh)meshes.push(m.geometry)})
  assert.equal(parts.length,meshes.length)
  const delta=new T.Vector3(),normal=new T.Vector3(),expected=new T.Vector3()
  const palette=new T.Matrix4(),transform=new T.Matrix3()
  for(const [j,part] of parts.entries()){
    const {geometry:g,skeleton}=part,still=meshes[j]
    assert.deepEqual(g.index.array,still.index.array)
    const {position,skinIndex,skinWeight}=g.attributes
    const point=new T.Vector3()
    let gap=0,error=0
    for(let i=0;i<position.count;i++){
      part.getVertexPosition(i,point)
      expected.fromBufferAttribute(still.attributes.position,i)
      gap=Math.max(gap,point.distanceTo(expected))
      normal.fromBufferAttribute(g.attributes.normal,i)
      for(const [k,w] of part.morphTargetInfluences.entries()){
        if(w)normal.addScaledVector(delta.fromBufferAttribute(g.morphAttributes.normal[k],i),w)
      }
      palette.elements.fill(0)
      for(let k=0;k<4;k++){
        const w=skinWeight.getComponent(i,k),joint=skinIndex.getComponent(i,k)
        if(!w)continue
        for(let m=0;m<16;m++)palette.elements[m]+=w*skeleton.boneMatrices[16*joint+m]
      }
      normal.applyNormalMatrix(transform.getNormalMatrix(palette))
      expected.fromBufferAttribute(still.attributes.normal,i)
      error=Math.max(error,normal.distanceTo(expected))
    }
    assert.ok(gap<1e-6,`${label} part ${j}: surface displacement ${gap} m`)
    assert.ok(error<1e-5,`${label} part ${j}: normal error ${error}`)
  }
}

test('the OK loop freezes to the same posed skin, plates and normals after a backseek',async()=>{
  for(const [preset,target,side] of [['ok','fist','right'],['open','ok','left']]){
    const design={...request('hands.new'),preset,side,resolution:1.8,
      controls:{wristTurn:-31,wristFlex:12,thumbLength:-8}}
    const {parts,at}=await player(animatedHand(design,target))
    const peak=handFile({...design,preset:target},'glb')
    at(1.2)
    await checkFrozen(parts,peak,target)
    at(2.1)
    at(0)
    await checkFrozen(parts,handFile(design,'glb'),preset)
    at(1.2)
    await checkFrozen(parts,peak,target)
  }
})

// Select actual rendered triangles using their bind weights. Two close
// fingers can exchange spatial order during a curl, so selecting by world
// coordinates would hide precisely the crossings this test is looking for.
function digitSurface(mesh,include){
  const {skinIndex,skinWeight}=mesh.geometry.attributes
  const wanted=Array.from({length:skinIndex.count},(_,i)=>{
    let best=0
    for(let k=1;k<4;k++)if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,best))best=k
    return include(skinIndex.getComponent(i,best))
  })
  const tri=mesh.geometry.index.array,faces=[]
  for(let k=0;k<tri.length;k+=3){
    const a=tri[k],b=tri[k+1],c=tri[k+2]
    if(wanted[a]&&wanted[b]&&wanted[c])faces.push(a,b,c)
  }
  assert.ok(faces.length>0)
  const vertices=new Set(faces),p=new T.Vector3()
  const position=new T.BufferAttribute(new Float32Array(skinIndex.count*3),3)
  const geometry=new T.BufferGeometry().setAttribute('position',position).setIndex(faces)
  return ()=>{
    for(const i of vertices)mesh.getVertexPosition(i,p).toArray(position.array,3*i)
    if(geometry.boundsTree)geometry.boundsTree.refit()
    else geometry.boundsTree=new MeshBVH(geometry)
    geometry.boundsTree.getBoundingBox(geometry.boundingBox)
    return geometry
  }
}

test('the index and middle nails clear the moving thumb during the entire closing arc',async()=>{
  const world=new T.Matrix4()
  for(const preset of ['ok','pinch','point']){
    const bytes=animatedHand({...request('hands.new'),preset,resolution:2},'fist')
    const {parts:[skin,nails],at}=await player(bytes)
    const thumb=digitSurface(skin,k=>k<=3)
    const plates=digitSurface(nails,k=>k===7||k===11)
    // Frames 66–78 hold. The return path is the reverse of this arc.
    for(let f=0;f<=66;f++){
      at(f/60)
      assert.equal(thumb().boundsTree.intersectsGeometry(plates(),world),false,`${preset} at f${f}`)
    }
  }
})
