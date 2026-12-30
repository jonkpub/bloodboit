import {collect,engine,input,invoke,output} from '../blood.js'
import {packModes} from './calf-fit.js'

const values=a=>input(Float64Array,a)
const result=a=>output(Float64Array,a)
const bindings=new WeakMap()

export function skinInput(skin){
  return bindings.get(skin)
}

// The worker and the main thread share a binding format. Store the
// material coordinates at bind time and refresh the relief every frame.
export function calfSurface({points,basis},cage,fit){
  const {sides,rows,rings}=cage,{n}=fit
  const count=points.length,size=4+n+3*fit.free.length+count*(9+3*n)
  if(size>32000000)throw RangeError('Calf surface too large')
  const data=new Float64Array(14*count),edits=new Float64Array(4*count)
  const vertices=new Set(points.map(p=>p.k/3))
  function samples(){
    for(let i=0;i<count;i++){
      const p=points[i],k=14*i
      data[k]=p.k;data[k+1]=p.t;data[k+2]=p.a;data[k+3]=p.b
      data[k+4]=p.nx;data[k+5]=p.ny;data[k+6]=p.nz
      data[k+7]=p.fade;data[k+8]=p.balance
      data[k+9]=p.lift??0;data[k+10]=p.mark??0
      data[k+11]=p.dx??0;data[k+12]=p.dy??0;data[k+13]=p.dz??0
    }
    return data
  }
  const plan=collect(engine.humanoit_bind_calf_surface,Float64Array,size,
    values([sides,rows,rings,basis.length]),values(packModes(fit)),values(samples()))
  if(plan[0]===-1)return
  const residual=plan.subarray(4,4+n)
  function displace(q,gain){
    invoke(engine.humanoit_calf_skin_displace,values(plan),values(samples()),values(q),gain,result(edits))
    for(let i=0;i<count;i++){
      const p=points[i],k=4*i
      p.lift=edits[k];p.dx=edits[k+1];p.dy=edits[k+2];p.dz=edits[k+3]
    }
  }
  function patch({vertex,t=.63,angle=0,radius=.027}){
    if(vertex!=null&&!vertices.has(vertex))return
    const out=new Float64Array(1+2*n)
    invoke(engine.humanoit_calf_skin_patch,values(plan),values(samples()),
      values([basis.length,vertex??-1,t,angle,radius]),result(out))
    if(!out[0])return
    return {load:out.slice(1,1+n),center:out[0]===2?out.slice(1+n):undefined}
  }
  function volume(q){
    const out=new Float64Array(1)
    invoke(engine.humanoit_calf_skin_volume,values(residual),values(q),result(out))
    return out[0]
  }
  const skin={displace,volume,patch,has:i=>vertices.has(i)}
  bindings.set(skin,{plan,residual,samples})
  return skin
}
