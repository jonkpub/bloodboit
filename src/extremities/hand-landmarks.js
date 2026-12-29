// These charts belong to the installed rest mesh. Keep the flat buffers
// for rendering and construct named Three.js values only for inspection.
import {Vector3} from 'three'
import {engine,input,output,invoke,request} from '../blood.js'

export const handLayout=request('hands.detail_layout')
const count=handLayout.columns.length
const cache=new WeakMap()
const names=body=>input(Uint8Array,new TextEncoder().encode(JSON.stringify(body.jointNames)))
const floats=data=>input(Float64Array,data)
const indices=data=>input(Uint32Array,data)
const vector=({x,y,z})=>new Vector3(x,y,z)

export function handFrame(body,side){
  const buffer=new Uint8Array(16384)
  let size
  invoke((...args)=>{
    size=engine.humanoit_hand_frame(...args)
    return size>0&&size<=buffer.length
  },names(body),floats(body.jointBase),floats(body.jointRotation),+(side==='left'),output(Uint8Array,buffer))
  const data=JSON.parse(new TextDecoder().decode(buffer.subarray(0,size)))
  const wrist=vector(data.wrist),forward=vector(data.forward),across=vector(data.across),up=vector(data.up)
  const ray=data.ray.map(r=>{
    for(const key of ['base','middle','tip','tangent','top','lateral','axis','pad'])r[key]=vector(r[key])
    return r
  })
  const v=new Vector3()
  const chart=point=>{
    v.subVectors(point,wrist)
    return [data.x_scale*v.dot(across),data.y_scale*v.dot(forward),v.dot(up)]
  }
  return {ray,chart,wrist,forward,across,up}
}

function sample(body,side){
  const vertices=body.anchor.length/3
  const probes=new Float64Array(1+handLayout.web.length)
  let data=new Float64Array(count*Math.min(4096,vertices))
  for(let pass=0;pass<2;pass++){
    let size
    invoke((...args)=>{
      size=engine.humanoit_hand_chart(...args)
      return size>=0&&size%count===0&&size<=vertices*count
    },names(body),floats(body.jointBase),floats(body.jointRotation),floats(body.anchor),
      indices(body.offsets),indices(body.jointIds),floats(body.weights),indices(body.triangles),
      floats(body.nailMask??[]),+(side==='left'),output(Float64Array,data),output(Float64Array,probes))
    if(size<=data.length)return {rows:data.slice(0,size),web:probes.slice(probes[0]?1:probes.length)}
    data=new Float64Array(size)
  }
  throw Error('Inconsistent hand chart size.')
}

function record(body,side){
  let sides=cache.get(body)
  if(!sides)cache.set(body,sides={})
  return sides[side]??=sample(body,side)
}

export function handChart(body,side){
  const entry=record(body,side)
  if(entry.chart)return entry.chart
  const {rows,web}=entry
  const samples=[]
  for(let k=0;k<rows.length;k+=count){
    const row={}
    for(let j=0;j<count;j++)row[handLayout.columns[j]]=rows[k+j]
    samples.push(row)
  }
  let aperture=null
  if(web.length){
    aperture={thumb:{},index:{}}
    for(const [i,key] of handLayout.web.entries()){
      const [probe,field]=key.split('.')
      if(field!=='k'||web[i]>=0)aperture[probe][field]=web[i]
    }
  }
  return entry.chart={samples,web:aperture}
}
export function handSamples(body,side){return handChart(body,side).samples}

// Remap the selected vertices once. Posing now transfers only a hand's
// positions and attributes instead of the entire character on every frame.
export function handPatch(body,side){
  const entry=record(body,side)
  if(entry.patch)return entry.patch
  const rows=entry.rows.slice(),web=entry.web.slice()
  const ids=new Uint32Array(rows.length/count)
  for(let i=0;i<ids.length;i++){
    const k=i*count
    ids[i]=rows[k]
    rows[k]=i
    rows[k+1]=3*i
  }
  for(const [i,key] of handLayout.web.entries())if(key.endsWith('.k')&&web[i]>=0){
    const slot=ids.indexOf(web[i]/3)
    web[i]=slot<0?-1:slot*3
  }
  return entry.patch={rows,web,ids}
}
