// Read back actual world-space vertices from the generated Blood film.
// Independent references: Three.js for hands and figures, analytic transforms for the
// multi-weight fixture (Three's built-in skinning uses only JOINTS_0).
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {chunks} from '../../src/rig/sparse.js'
import {player,times} from '../../tests/fixtures/shot-reference.mjs'

function decode(bytes,keys){
  let offset=0
  const get=()=>{const v=bytes.readUInt32LE(offset);offset+=4;return v}
  const values=n=>{
    const v=new Float32Array(bytes.buffer,bytes.byteOffset+offset,n)
    offset+=4*n
    return v
  }
  const count=get(),draws=get()
  const samples=keys.map(t=>{
    const nodes=values(count*3)
    const parts=Array.from({length:draws},()=>({node:get(),data:values(get()*6)}))
    for(const {data} of parts)for(let i=0;i<data.length;i+=6){
      assert.ok(Number.isFinite(data[i]+data[i+1]+data[i+2]))
      assert.ok(Math.abs(Math.hypot(data[i+3],data[i+4],data[i+5])-1)<1e-5)
    }
    return {nodes,parts,t}
  })
  assert.equal(offset,bytes.length)
  assert.deepEqual(samples.at(-1),samples.find(s=>s.t===keys.at(-1)),'backseek')
  return samples
}
function comparison(){
  let max=0,count=0
  function close(data,i,x,y,z){
    const error=Math.hypot(data[i]-x,data[i+1]-y,data[i+2]-z)
    if(!(error<2e-6))assert.fail(`sample ${count}: expected [${x},${y},${z}], got [${data.slice(i,i+3)}]`)
    max=Math.max(max,error)
    count++
  }
  return {close,report:scope=>console.log(`${scope}: ${count} vectors, maximum absolute error ${max.toExponential(3)}`)}
}

export async function compareRig(bytes,sample,label){
  const joints=chunks(bytes).json.skins[0].joints
  const {parts,bones,at}=await player(bytes)
  const {close,report}=comparison()
  const point=new Vector3()
  for(const frame of decode(sample(1,times),times)){
    at(frame.t)
    for(let i=0;i<bones.length;i++){
      bones[i].getWorldPosition(point)
      close(frame.nodes,3*joints[i],point.x,point.y,point.z)
    }
    assert.equal(frame.parts.length,parts.length)
    for(const [i,mesh] of parts.entries()){
      const data=frame.parts[i].data
      assert.equal(data.length,mesh.geometry.attributes.position.count*6)
      for(let j=0;j<data.length/6;j++){
        mesh.getVertexPosition(j,point).applyMatrix4(mesh.matrixWorld)
        close(data,j*6,point.x,point.y,point.z)
      }
    }
  }
  report(label)
}

// Editor output uses five influences per animated mask vertex. Compare to
// authored movement directly; a four-influence preview would drop the fifth.
export function compareEditor(bytes,sample,mode){
  const {json,bin}=chunks(bytes)
  const prim=json.meshes[0].primitives[0]
  const field=id=>{
    const a=json.accessors[id]
    return bin.byteOffset+(json.bufferViews[a.bufferView].byteOffset??0)+(a.byteOffset??0)
  }
  const n=json.accessors[prim.attributes.POSITION].count
  const rest=new Float32Array(bin.buffer,field(prim.attributes.POSITION),3*n)
  const extra=mode==='game'?null:new Uint16Array(bin.buffer,field(prim.attributes.JOINTS_1),4*n)
  const mask=[]
  if(extra)for(let i=0;i<n;i++)if(extra[4*i])mask.push(i)
  if(mode!=='game')assert.ok(mask.length>20)
  const times=mode==='reel'?[0,.175,.35,.7,1.05,35.35,35.7,.35]:[0,.375,1,1.875,2,.375]
  const {close,report}=comparison()
  for(const {parts,t} of decode(sample(mode==='game'?0:1,times),times)){
    assert.equal(parts.length,1)
    const {data}=parts[0]
    assert.equal(data.length,n*6)
    for(let i=0;i<n;i++){
      const k=3*i
      const y=mode==='take'&&extra[4*i] ? .02*(1-Math.abs(1-t)) : 0
      const step=Math.floor(t/.7+1e-6)
      const z=mode==='reel'&&i===mask[step%mask.length] ? .009*Math.max(0,1-Math.abs(1-2*(t/.7-step))) : 0
      close(data,6*i,rest[k],rest[k+1]-y,rest[k+2]+z)
    }
  }
  report('editor '+mode)
}

export function compareActor(bytes,sample){
  const {json,bin}=chunks(bytes)
  const id=name=>json.nodes.findIndex(n=>n.name===name)
  const positions=name=>{
    const mesh=json.meshes[json.nodes[id(name)].mesh]
    const field=json.accessors[mesh.primitives[0].attributes.POSITION]
    const offset=(json.bufferViews[field.bufferView].byteOffset??0)+(field.byteOffset??0)
    return new Float32Array(bin.buffer,bin.byteOffset+offset,3*field.count)
  }
  const base=positions('Surface'),marker=positions('Marker'),fade=positions('Fade')
  const {close,report}=comparison()
  const keys=[0,.374,.4999,.5,.75,1,1.821,2,.374]
  for(const clip of [1,2,3,0]){
    for(const frame of decode(sample(clip,keys),keys)){
      const part=name=>frame.parts.find(p=>p.node===id(name)).data
      const body=part('Surface'),ball=part('Marker'),flag=part('Fade')
      const t=frame.t
      const bend=clip===1?1-Math.abs(1-t):0
      const step=clip===2&&t>=.5&&t<1?1:0
      const pulse=clip===2?Math.max(0,1-Math.abs(1-2*t)):0
      const a=Math.PI*bend/4,c=Math.cos(a),s=Math.sin(a)
      function world(out,i,x,y,z,w){
        close(out,i,.2+1.25*(x+(c*x-s*y-x)*w+.2*step),
          -.1+1.25*(y+(s*x+c*y-y)*w+.1*step),.05+1.25*z)
      }
      // Sparse morph first, then 80% hinge + 20% second influence set.
      for(let i=0;i<base.length;i+=3){
        const [x,y,z]=base.subarray(i,i+3)
        world(body,2*i,x,y+(y>.6?.22*bend:0),z,y>0?.8:0)
      }
      for(let i=0;i<marker.length;i+=3){
        const [x,y,z]=marker.subarray(i,i+3)
        world(ball,2*i,x*(1+.5*pulse),.92+y*(1-.5*pulse),z,1)
      }
      // Cubic Hermite endpoints 0 and 1, tangents 1 and 0, interval 2 s.
      const u=t/2,f=clip===3?u*(2-u):.25
      const ny=-.36*f/1.1,n=Math.hypot(ny,1)
      for(let i=0;i<fade.length;i+=3){
        const [x,y,z]=fade.subarray(i,i+3)
        close(flag,2*i,.2+1.25*(x-.52),-.1+1.25*(1.1*y-.4),.05+1.25*(z+(i<6?.24*f:0)))
        close(flag,2*i+3,0,ny/n,1/n)
      }
    }
  }
  report('actor · linear, step, cubic, held pose')
}
