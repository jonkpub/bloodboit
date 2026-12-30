// The host owns object identities and callbacks. Blood chooses the contact
// samples, advances recovery, and applies the loads to the shared surface.
import {Vector3} from 'three'
import {collect,engine,input,inOut,invoke} from '../blood.js'
import {controls,feel,indices,numbers,zones} from './pressure-tools.js'

const sides=['edge','waist','l','r',undefined]
const sideOf=s=>s==='l'||s==='left'?1:s==='r'||s==='right'?2:0
const xyz=v=>[v.x,v.y,v.z]
const empty=new Float64Array(0),noQueries=Uint32Array.of(0)
export const indentation=(c,softness)=>engine.humanoit_indentation(c.load,c.limit,softness)

function edgeSamples(edges){
  const data=new Float64Array(15*edges.length)
  let k=0
  for(const edge of edges){
    for(const v of [edge.a,edge.b]){
      data.set(v.triangle,k);k+=3
      data[k++]=v.x;data[k++]=v.y;data[k++]=v.z;data[k++]=v.touch??0
    }
    data[k++]=edge.load
  }
  return data
}

// Reuse the rest-space projections while a garment is stretching. A new
// cut or support width gets a new identity, so it cannot inherit pressure.
function edgeBindings({anchor,topology}){
  const bindings=new WeakMap()
  let next=1
  return (edges,c,data)=>{
    const dims=[+(c.region==='torso'),c.limit,c.half,c.spread??0]
    let bound=bindings.get(edges)
    if(!bound||bound.count!==edges.length||dims.some((v,i)=>v!==bound.dims[i])){
      const samples=collect(engine.humanoit_bind_elastic,Float64Array,anchor.length,
        numbers(anchor),indices(topology.offsets),indices(topology.neighbors),numbers(data),numbers(dims))
      bound={id:next++,dims,samples,count:edges.length}
      bindings.set(edges,bound)
    }
    return bound
  }
}

function packet(tools,identify,bind,stacked){
  const garments=[],blocks=[]
  for(const c of tools.garments??[]){
    const plane=c.plane,zone=c.region==null?null:zones.indexOf(c.region)
    const {load,limit,half,spread,bulge,recovery,sweep}=c
    const band={id:identify(c.id),side:sideOf(c.side),zone,load,limit,half,spread,bulge,recovery,sweep:sweep??[]}
    if(plane)band.plane=[plane.x,plane.z,plane.level]
    else{
      const edges=tools.elasticEdges?.(c.id)
      if(!edges?.length)continue
      const data=edgeSamples(edges)
      const cached=bind(edges,c,data)
      blocks.push(data,cached.samples)
      band.binding=cached.id;band.edges=edges.length
    }
    garments.push(band)
  }
  const edges=new Float64Array(blocks.reduce((n,b)=>n+b.length,0))
  let offset=0
  for(const block of blocks){edges.set(block,offset);offset+=block.length}
  const patches=(tools.patches??[]).map(p=>({
    id:identify(p.id),key:identify(p.key),side:sideOf(p.side),center:xyz(p.center),
    zone:zones.indexOf(p.region),support:p.support?.map(zone=>zones.indexOf(zone)),
    radius:p.radius,width:p.width,length:p.length,limit:p.limit,
    vector:p.vector?Array.from(p.vector):[],grip:p.grip,attached:!!p.attached
  }))
  const {damping,elasticity,contactTime:time}=tools
  const active=tools.activeSources?Array.from(tools.activeSources,identify):undefined
  return {edges,data:controls({garments,patches,damping,elasticity,time,active,
    live:typeof tools.contactAt==='function',stacked})}
}

// The plan lists plane contact, attached rim and material-space relief
// samples in callback order. Only the last kind needs refined positions.
function samplesFor(rows,tools,names,anchor,region){
  if(rows.length===1)return empty
  const data=[],point=new Vector3()
  for(let j=1;j<rows.length;){
    const kind=rows[j++],id=rows[j++],count=rows[j++]
    const points=rows.subarray(j,j+count)
    j+=count
    if(kind<=3){
      data.push(kind,id,count)
      for(const i of points){
        const value=tools.contactAt(names[id],sides[kind],point.fromArray(anchor,3*i))
        data.push(i,Number.isFinite(value)?value:1)
      }
    }else if(kind===4){
      const source=tools.patches[id]
      data.push(kind,id,count||1)
      if(!count)data.push(source.attached(point.copy(source.center)))
      for(const i of points)data.push(source.attached(point.fromArray(anchor,3*i)))
    }else{
      const source=tools.patches[id]
      const reference=collect(engine.humanoit_rise_points,Float64Array,3*count,
        numbers(anchor),indices(region?.parents??[]),indices(points))
      data.push(kind,id,reference.length/3)
      for(let i=0;i<reference.length;i+=3){
        const value=source.sample(point.fromArray(reference,i))
        data.push(value>0?Math.min(1,value):0)
      }
    }
  }
  return data
}

export function createLoadFields(body,tags,model){
  const {anchor}=body,bind=edgeBindings(body)
  const names=[],keys=new Map()
  function identify(name){
    if(!keys.has(name)){keys.set(name,names.length);names.push(name)}
    return keys.get(name)
  }
  let history=empty,retained=false,recovering=false
  function reset(){
    names.length=0;keys.clear();history=empty;retained=false;recovering=false
  }
  function prepare(tools,softness,mask,fade,stacked){
    if(!tools.garments?.length&&!tools.patches?.length&&!retained){
      if(history.length)reset()
      return
    }
    const {data,edges}=packet(tools,identify,bind,stacked)
    const rest=tools.garments?.some(g=>g.region==='torso'&&g.plane)?model?.restPositions:null
    const common=[data,input(Uint8Array,tags),numbers(anchor),numbers(rest??[]),
      feel(softness),numbers(edges),numbers(history)]
    // A grip without an attachment callback needs no host samples. Its
    // spring and footprint are evaluated during the displacement pass.
    const queries=tools.garments?.length||tools.patches?.some(p=>!p.vector||p.attached)
    const rows=queries?collect(engine.humanoit_load_queries,Uint32Array,tags.length+32,
      ...common,inOut(Uint8Array,mask),inOut(Float64Array,fade)):noQueries
    return {common,rows,tools,refine:!!rows[0]}
  }
  function sample(plan,region){
    const values=samplesFor(plan.rows,plan.tools,names,anchor,region)
    return [...plan.common,numbers(values)]
  }
  function update(out){
    const fields=[]
    let k=4
    for(let j=0;j<out[3];j++,k+=6){
      const result={id:names[out[k]],side:sides[out[k+1]],peak:out[k+3]}
      if(out[k+2]===1)result.rise=out[k+4]
      if(out[k+2]===2)result.travel=out[k+5]
      fields.push(result)
    }
    recovering=!!out[0];retained=!!out[1];history=out.subarray(k)
    return fields
  }
  return {prepare,sample,update,reset,retained:()=>retained,recovering:()=>recovering}
}

export function createPressurePreview(){
  let traction
  function begin(surface){
    const count=surface.length/3
    if(traction?.length!==count)traction=new Float32Array(count)
    else traction.fill(0)
    return traction
  }
  function display(surface,faces,pressure){
    invoke(engine.humanoit_load_preview,numbers(surface),indices(faces),
      numbers(traction),inOut(Float64Array,pressure))
  }
  return {begin,display}
}
