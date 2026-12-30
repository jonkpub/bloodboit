import {engine,input,inOut,invoke,output} from '../blood.js'

const values=x=>input(Float64Array,x)
const zero=[0,0,0]
const bindings=new WeakMap()
const vector=(a,k)=>[a[k],a[k+1],a[k+2]]

// Keep the public object small. The volume solver consumes the bonded
// samples and material history directly, including the probe depth.
export function contactInput(contact){
  if(!contact)return {samples:[],controls:[],support:[],size:0}
  const data=bindings.get(contact)
  if(!data)throw RangeError('Unbound calf contact')
  return data
}

export function readContact(data){
  if(!data.length)return {}
  const [depth,force,peak,overlap,center]=data,reactions=[],patches=[]
  const report={depth,force,reactions,peak,overlap,patches}
  if(center)report.center=vector(data,5)
  let at=9
  for(let i=0;i<data[8];i++){
    reactions.push({force:vector(data,at),center:vector(data,at+3)})
    const patch=new Map(),n=data[at+6]
    at+=7
    for(let j=0;j<n;j++,at+=8)patch.set(data[at],{u:data[at+1],v:data[at+2],z:data[at+3],
      r:data[at+4],s:data[at+5],t:data[at+6],load:data[at+7]})
    patches.push(patch)
  }
  return report
}

export function bindContact(points,count,probe,obstacles=[],previous){
  if(!probe&&!obstacles.length)return
  const samples=new Float64Array(points.length*13)
  for(const [i,{p,k,area,ids,w}] of points.entries()){
    if(p.length!==3||ids.length!==4||w.length!==4)throw RangeError('Invalid calf contact sample')
    samples.set([k,area,...p,...ids,...w],13*i)
  }
  return bindSamples(samples,count,probe,obstacles,previous)
}

export function bindSamples(samples,count,probe,obstacles=[],previous){
  if(!probe&&!obstacles.length)return
  const last=previous?.contact
  const controls=[count,obstacles.length,+!!probe,last?.depth??0]
  for(const [i,c] of obstacles.entries()){
    const patch=c.friction>0?last?.patches?.[i]:null
    const flags=(c.b?1:0)+(c.normal?2:0)+(c.modulus!=null?4:0)
    controls.push(flags,...c.a,...(c.b??zero),...(c.axis??zero),...(c.normal??zero),...(c.delta??zero),
      c.radius??0,c.friction??0,c.modulus??0,patch?.size??0)
    if(patch)for(const [id,q] of patch)controls.push(id,q.u,q.v,q.z,q.r,q.s,q.t,q.load)
  }
  if(probe)controls.push(...probe.origin,...probe.axis,probe.radius,probe.force??0,+(probe.depth!=null),probe.depth??0)
  const data=new Float64Array(3+15*(obstacles.length+(probe?1:0)))
  try{
    invoke(engine.humanoit_bind_calf_contact,values(samples),values(controls),output(Float64Array,data))
  }catch(cause){
    if(probe)throw RangeError('Probe outside the fitted calf',{cause})
    throw cause
  }
  const [initial,compliance,size]=data,support=data.subarray(3)
  function energy(x,g,report){
    const out=new Float64Array(report?size+1:1)
    invoke(engine.humanoit_calf_contact_energy,values(samples),values(controls),values(x),
      inOut(Float64Array,g),output(Float64Array,out))
    if(report)Object.assign(report,readContact(out.subarray(1)))
    return out[0]
  }
  function surface(p,r,s,t,depth){
    const out=new Array(3)
    invoke(engine.humanoit_calf_contact_surface,values(support),values([...p,r,s,t,depth]),
      output(Float64Array,out))
    return out
  }
  const contact={energy,initial,compliance,surface}
  bindings.set(contact,{samples,controls,support,size})
  return contact
}
