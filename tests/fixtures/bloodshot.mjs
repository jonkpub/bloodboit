// All geometry, keys and pixels here are synthetic. No character files, remote
// textures, private solver tables or camera input are needed.
import {registerHooks} from 'node:module'
import {gzipSync,deflateSync,crc32} from 'node:zlib'
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {chunks,compactGlb,writeGlb} from '../../src/rig/sparse.js'

export async function readBlobs(fn){
  const previous=globalThis.FileReader
  globalThis.FileReader=class {
    async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
  }
  try{return await fn()}
  finally{if(previous)globalThis.FileReader=previous;else delete globalThis.FileReader}
}

export function syntheticTables(){
  const tables={'posing/solver-data.js':{drivers:[],twists:[],count:0,packed:gzipSync(Buffer.alloc(0)).toString('base64')}}
  tables['rig/mapping.json']=Array.from({length:51},(_,i)=>({name:'Synthetic_'+i}))
  return registerHooks({load(url,context,next){
    if(url.endsWith('/epic/tables.js'))return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(tables)}
    return next(url,context)
  }})
}

// Exercise the public editor entry point, including the real posed-rig
// exporter. Only the model input and unavailable private table are replaced.
export async function posedExport(bloodshot=true,covered=false){
  const hooks=syntheticTables()
  try{
    const {exportAsset}=await import('../../src/app/export.js')
    const geometry=new T.CapsuleGeometry(.19,.8,6,12)
    const n=geometry.attributes.position.count
    const mesh=new T.Mesh(geometry),group=new T.Group()
    const marker=(x,color)=>{
      const object=new T.Mesh(new T.SphereGeometry(.095,16,10),new T.MeshStandardMaterial({color}))
      object.name=x<0?'Left marker':'Right marker'
      object.position.set(x,.4,.15)
      return object
    }
    group.add(mesh,marker(-.14,0x008db0),marker(.14,0xd78932))
    const body={indices:geometry.index.array,baseIndex:Uint32Array.from({length:n},(_,i)=>i),
      uv:geometry.attributes.uv.array,jointNames:['root','head'],parents:[-1,0],
      skinIndices:new Uint16Array(4*n),skinWeights:new Float32Array(4*n)}
    for(let i=0;i<n;i++){
      body.skinIndices[4*i]=geometry.attributes.position.getY(i)>0?1:0
      body.skinWeights[4*i]=1
    }
    const figure={group,mesh,geometry,body,surface:{library:{ready:async()=>{}}},exportNormals:()=>geometry.attributes.normal}
    const model={joints:[0,0,0,0,.38,0],rotations:[0,0,0,1,0,0,0,1]}
    const look={clothing:false}
    const ctx={stage:{figure,model,look},model,s:{name:'01 · Posed',look,globalScale:1.5},resolution:512}
    if(covered){
      // Test the two permission paths with flags only, never with licensed data.
      ctx.s.engine='epic'
      look.groom={cut:'custom',strandOnly:true,pending:true}
      figure.studio={root:{visible:true}}
    }
    return await readBlobs(()=>exportAsset(ctx,'glb',(bytes,name,type,terms)=>({bytes,name,type,terms}),{textures:false,bloodshot}))
  }finally{hooks.deregister()}
}

function pngChunk(kind,bytes){
  const data=Buffer.concat([Buffer.from(kind),bytes])
  const size=Buffer.alloc(4),crc=Buffer.alloc(4)
  size.writeUInt32BE(bytes.length)
  crc.writeUInt32BE(crc32(data))
  return Buffer.concat([size,data,crc])
}

// Small red/transparent checker. Keep the PNG embedded in a GLB bufferView.
function checker(){
  const rows=[]
  for(let y=0;y<16;y++){
    const line=[0]
    for(let x=0;x<16;x++)line.push(249,144,75,((x>>2)^(y>>2))&1?255:0)
    rows.push(Buffer.from(line))
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    pngChunk('IHDR',Buffer.from([0,0,0,16,0,0,0,16,8,6,0,0,0])),
    pngChunk('IDAT',deflateSync(Buffer.concat(rows))),pngChunk('IEND',Buffer.alloc(0))])
}

export async function performanceGlb(){
  const root=new T.Group(),lower=new T.Bone(),upper=new T.Bone()
  root.name='Fixture'
  lower.name='Base'
  upper.name='Hinge'
  lower.add(upper)
  root.add(lower)
  const g=new T.BoxGeometry(.42,1.4,.26,2,10,2)
  const pos=g.attributes.position,n=pos.count
  const joints=new Uint16Array(n*4),weights=new Float32Array(n*4)
  const extra=new Uint16Array(n*4),extraWeights=new Float32Array(n*4)
  const changes=new Float32Array(n*3)
  for(let i=0;i<n;i++){
    const y=pos.getY(i)
    weights[i*4]=1
    if(y>0){
      joints[i*4]=1
      weights[i*4]=.8
      extraWeights[i*4]=.2
    }
    if(y>.6)changes[i*3+1]=.22
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  g.setAttribute('joints_1',new T.BufferAttribute(extra,4))
  g.setAttribute('weights_1',new T.BufferAttribute(extraWeights,4))
  g.morphTargetsRelative=true
  g.morphAttributes.position=[new T.BufferAttribute(changes,3)]
  const shell=new T.SkinnedMesh(g,new T.MeshStandardMaterial({color:0x387bb6,roughness:.37}))
  shell.name='Surface'
  root.add(shell)
  shell.bind(new T.Skeleton([lower,upper]))
  const ball=new T.Mesh(new T.SphereGeometry(.14,16,10),new T.MeshStandardMaterial({color:0xe89a32}))
  ball.name='Marker'
  ball.position.set(0,.92,0)
  upper.add(ball)
  const card=new T.Mesh(new T.PlaneGeometry(.35,.5),new T.MeshStandardMaterial({name:'Checker',side:T.DoubleSide}))
  card.position.set(.52,-.4,0)
  card.name='Cutout'
  root.add(card)
  const fade=new T.PlaneGeometry(.32,.5)
  fade.setAttribute('color',new T.Float32BufferAttribute([.1,.8,.55,.1,.1,.8,.55,.1,.1,.8,.55,1,.1,.8,.55,1],4))
  const flag=new T.Mesh(fade,new T.MeshStandardMaterial({vertexColors:true,transparent:true,side:T.DoubleSide}))
  flag.position.set(-.52,-.4,0)
  flag.name='Fade'
  root.add(flag)
  const identity=[0,0,0,1],angle=Math.PI/8
  const rotation=new T.QuaternionKeyframeTrack('Hinge.quaternion',[0,1,2],
    [...identity,0,0,Math.sin(angle),Math.cos(angle),...identity])
  const shape=new T.NumberKeyframeTrack('Surface.morphTargetInfluences',[0,1,2],[0,1,0])
  const move=new T.VectorKeyframeTrack('Base.position',[0,.5,1],[0,0,0,.2,.1,0,0,0,0],T.InterpolateDiscrete)
  const pulse=new T.VectorKeyframeTrack('Marker.scale',[0,.5,1],[1,1,1,1.5,.5,1,1,1,1])
  root.scale.setScalar(1.25)
  root.position.set(.2,-.1,.05)
  const animations=[new T.AnimationClip('Bend',2,[rotation,shape]),new T.AnimationClip('Step',1,[move,pulse])]
  const bytes=await readBlobs(()=>new GLTFExporter().parseAsync(root,{binary:true,trs:true,animations}))
  const {json,bin}=chunks(compactGlb(new Uint8Array(bytes)))
  // Keep the skinned surface at scene level; the scaled parent moves the
  // skeleton. Its matrix must be applied exactly once (through the palette).
  const surface=json.nodes.findIndex(n=>n.name==='Surface')
  json.nodes[0].children=json.nodes[0].children.filter(i=>i!==surface)
  json.scenes[0].nodes.push(surface)

  const buffers=[bin]
  let offset=bin.length
  function append(type,width,data,bounds={}){
    const array=new Float32Array(data)
    const bufferView=json.bufferViews.length
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:array.byteLength})
    buffers.push(new Uint8Array(array.buffer))
    offset+=array.byteLength
    const id=json.accessors.length
    json.accessors.push({bufferView,componentType:5126,count:data.length/width,type,...bounds})
    return id
  }
  // A painted, unskinned mesh with a dense morph, default node weight,
  // nonuniform scale and a two-second cubic channel. Tangents are per second.
  const node=json.nodes.findIndex(n=>n.name==='Fade')
  const mesh=json.meshes[json.nodes[node].mesh]
  json.nodes[node].weights=[.25]
  json.nodes[node].scale=[1,1.1,1]
  mesh.weights=[0]
  const POSITION=append('VEC3',3,[0,0,.24,0,0,.24,0,0,0,0,0,0],{min:[0,0,0],max:[0,0,.24]})
  const NORMAL=append('VEC3',3,Array(4).fill([0,-.36,0]).flat())
  mesh.primitives[0].targets=[{POSITION,NORMAL}]
  const input=append('SCALAR',1,[0,2],{min:[0],max:[2]})
  const output=append('SCALAR',1,[0,0,1,0,1,0])
  json.animations.push({name:'Ripple',channels:[{sampler:0,target:{node,path:'weights'}}],
    samplers:[{input,output,interpolation:'CUBICSPLINE'}]})

  const picture=checker()
  json.images=[{bufferView:json.bufferViews.length,mimeType:'image/png'}]
  json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:picture.length})
  json.textures=[{source:0}]
  const material=json.materials.find(m=>m.name==='Checker')
  material.alphaMode='MASK'
  material.alphaCutoff=.5
  material.pbrMetallicRoughness.baseColorTexture={index:0}
  json.buffers[0].byteLength=offset+picture.length
  return writeGlb(json,Buffer.concat([...buffers,picture]))
}

// A nonmusical stereo test signal. The levels cross midway so a swapped
// channel, shifted timestamp or truncated recording changes the comparison.
export function testRecording(length=96000){
  const planes=[new Float32Array(length),new Float32Array(length)]
  let seed=87
  for(let i=0;i<length;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    const gain=.29*Math.max(0,Math.min(1,(i-1440)/4800,(length-1441-i)/4800))
    const sample=(seed/4294967296-.5)*gain
    planes[0][i]=sample*(1-.58*i/length)
    planes[1][i]=sample*(.42+.58*i/length)
  }
  return {length,sampleRate:48000,numberOfChannels:2,getChannelData:i=>planes[i]}
}
