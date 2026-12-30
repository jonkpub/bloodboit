// Tool membership is measured on the incoming mesh, then evaluated once
// the garments have moved the surface. Both stages use the same Blood plan.
import {Vector3} from 'three'
import {collect,engine,input,inOut,request} from '../blood.js'
import {segments} from './contact.js'

export const ringSteps=request('dynamics.ring_steps')
const encoder=new TextEncoder()
export const zones=['feet','hands','arms','legs','torso']
const digits=['','thumb','index','middle','ring','pinky']
const joints=[...new Set(Object.values(segments).flat())]

export const numbers=data=>input(Float64Array,data)
export const indices=data=>input(Uint32Array,data)
export const controls=data=>input(Uint8Array,encoder.encode(JSON.stringify(data)))
export const feel=softness=>numbers(zones.map(key=>softness(key)??0))

// Stable tag order for all meshes: three bits for the tissue zone, two
// for the side and three for the digit. A missing digit means ordinary skin.
export function surfaceTags(body,ids){
  const n=body.anchor.length/3
  const tags=new Uint8Array(n)
  for(let i=0;i<n;i++){
    const zone=zones.indexOf(ids.zone?.[i])
    const side=ids.side?.[i]
    const digit=digits.indexOf(ids.digit?.[i])
    tags[i]=(zone>=0?zone:4)+(side==='l'?8:side==='r'?16:0)+(digit>0?32*digit:0)
  }
  return tags
}

export function bindTools(body,ids,tags){
  const {anchor,topology}=body
  const slots=joints.filter(name=>ids[name]!=null).map(name=>({name,index:ids[name]}))
  const probeStart=5+3*ringSteps
  const guides=new Float64Array(probeStart+6)
  let capacity=128+tags.length
  function prepare(frame,tools,softness,mask,weights){
    const {ring,cuff,probe,supportPlane,seated}=tools
    if(!ring&&!probe&&!supportPlane&&cuff==null)return
    const settings={cuff,probe,seated,slots:ring||cuff!=null?slots:[]}
    if(ring){
      const {key,t,width,depth,tilt}=ring
      const [part,side]=key.split('_')
      settings.ring={part,side,t,width,depth,tilt}
    }
    if(supportPlane){
      const {point,inward,mode='tangent',offset,radius}=supportPlane
      settings.plane={point,inward,mode,offset,radius}
    }
    const graph=probe&&topology
    const plan=collect(engine.humanoit_pressure_plan,Float64Array,capacity,controls(settings),
      input(Uint8Array,tags),feel(softness),numbers(anchor),indices(graph?.offsets??[]),
      indices(graph?.neighbors??[]),numbers(frame.positions),numbers(frame.normals),
      numbers(settings.slots.length?frame.joints:[]),inOut(Uint8Array,mask),inOut(Float64Array,weights))
    capacity=Math.max(capacity,plan.length)
    if(plan.length>3)return {data:plan,refine:!!plan[0]}
  }
  function result(plan){
    const bands=[]
    if(!plan)return {bands,probe:undefined}
    if(guides[0])bands.push({center:new Vector3().fromArray(guides,1),peak:guides[4],
      loop:Float32Array.from(guides.subarray(5,probeStart))})
    const probe=guides[probeStart]?{center:new Vector3().fromArray(guides,probeStart+1),
      radius:guides[probeStart+4],peak:guides[probeStart+5]}:undefined
    return {bands,probe}
  }
  return {prepare,guides,result}
}
