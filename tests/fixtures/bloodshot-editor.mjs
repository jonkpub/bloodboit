// Exercise the editor's real joinRig, animated GLB, multi-weight skin,
// expression reel and reduced game exporters with a procedural figure.
// The synthetic binding fills the interfaces normally provided by a local
// character package. No installed assets, facial calibration or camera input.
import * as T from 'three'
import {readBlobs,syntheticTables} from './bloodshot.mjs'
import {figureParts} from './bloodshot-rig.mjs'

function neutral({HEAD,JOINTS,LIDS,LASH}){
  const {bones,geometry,cheeks,anchors}=figureParts(342)
  const {position,normal,skinIndex}=geometry.attributes
  const head=bones.findIndex(b=>b.name==='head')
  const shared=27,faceCount=LIDS+LASH
  const jointNames=bones.map(b=>b.name)
  const joints=Float32Array.from(bones.flatMap(b=>anchors.get(b).toArray()))
  const rotations=Float32Array.from({length:4*bones.length},(_,i)=>+(i%4===3))
  const parents=Int16Array.from(bones,b=>bones.indexOf(b.parent))
  const count=HEAD+position.count
  const positions=new Float32Array(count*3),normals=positions.slice()
  const baseIndex=Uint32Array.from({length:position.count},(_,i)=>i+HEAD)
  const jointIds=new Uint16Array(count).fill(head)
  // Put the moving lower mask in the facial region, the rest on the body.
  cheeks.forEach((i,k)=>{baseIndex[i]=k})
  for(let i=0;i<position.count;i++){
    const j=baseIndex[i]
    positions.set(position.array.subarray(3*i,3*i+3),3*j)
    normals.set(normal.array.subarray(3*i,3*i+3),3*j)
    jointIds[j]=skinIndex.getX(i)
  }
  // Four non-collinear landmarks for the editor's accessory follower.
  for(const [id,x,y] of [[9958,.08,1.73],[15954,-.08,1.73],[2949,0,1.78],[2970,0,1.67]])
    positions.set([x,y,0],3*id)
  const anchor=positions.slice(0,3*HEAD)
  const offsets=Uint32Array.from({length:count+1},(_,i)=>i)
  const skin={offsets,jointIds,weights:new Float32Array(count).fill(1)}
  const skinOffsets=Uint32Array.from({length:faceCount+1},(_,i)=>Math.min(cheeks.length,i)*5)
  const binding={
    jointNames:Array.from({length:JOINTS},(_,i)=>i<shared?jointNames[i]:'FACIAL_Test_'+i),
    parents:Uint16Array.from({length:JOINTS},(_,i)=>i<shared?0:head),
    bindRot:Float32Array.from({length:9*JOINTS},(_,i)=>+(i%9%4===0)),
    transform:[1,0,0,0,0,1,0,0,0,0,1,0],
    joints:Float32Array.from({length:3*JOINTS},(_,i)=>i%3===1?165:0),
    head:anchor,mask:new Float32Array(HEAD).fill(1),skinOffsets,
    skinIds:Uint16Array.from({length:skinOffsets.at(-1)},(_,i)=>JOINTS-1-i%5),
    skinWeights:Float32Array.from({length:skinOffsets.at(-1)},(_,i)=>[.35,.25,.2,.125,.075][i%5]),
    channels(raw,out){
      out.fill(0)
      for(let i=JOINTS-5;i<JOINTS;i++)out[9*i+1]=-2*raw[0]
      return out
    }
  }
  const previewPose=()=> (raw,out=new Float32Array(faceCount*3))=>{
    out.set(anchor)
    for(let i=0;i<cheeks.length;i++)out[3*i+1]-=.02*raw[0]
    return out
  }
  const indices=geometry.index.array
  const body={indices,baseIndex,uv:new Float32Array(2*position.count),jointNames,parents,anchor:positions,
    head:{binding:()=>binding,previewPose},triangles:Uint32Array.from(indices,i=>baseIndex[i])}
  const model={joints,rotations,skin,positions,rest:{headProjection:new T.Matrix4().elements},
    head:{anchor,raw:new Float32Array(263),teeth:[],lashes:[],eyeLeft:[],eyeRight:[]}}
  const group=new T.Group(),mesh=new T.Mesh(new T.BufferGeometry())
  mesh.geometry.setAttribute('position',new T.BufferAttribute(positions,3))
  group.add(mesh)
  const figure={body,mesh,group,geometry:mesh.geometry,exportNormals:()=>new T.BufferAttribute(normals,3),
    surface:{library:{ready:async()=>{}}}}
  const look={clothing:false,fiberOutput:'none'}
  const stage={model,figure,look}
  return {stage,cheeks,faceCount}
}

export async function editorRig(mode){
  const hooks=syntheticTables()
  try{
    const {glb}=await import('../../src/studio/rig-export.js')
    const {poses}=await import('../../src/rig/morphs.js')
    const {stage,cheeks,faceCount}=neutral(await import('../../src/head/archive.js'))
    const state={look:stage.look,head:{}}
    const rig={state}
    if(mode==='take'){
      rig.performance=true
      rig.multi=true
      const sampler=()=>t=>({raw:[1-Math.abs(1-t)]})
      rig.motion={clip:{id:'Lower mask',length:2,fps:30,sampler}}
    }else{
      rig.shapes=poses.map(({name},i)=>{
        const delta=new Float32Array(3*faceCount)
        delta[(i%cheeks.length)*3+2]=.009
        return {name,delta}
      })
      if(mode==='game')rig.game={profile:'godot'}
      else if(mode==='reel')rig.multi=rig.reel=true
      else throw Error('Unknown test fixture')
    }
    return await readBlobs(()=>glb(stage,'Test figure',512,rig,{textures:false}))
  }finally{hooks.deregister()}
}
