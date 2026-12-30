import {engine,input,invoke,output} from '../blood.js'
import {sampleCage,buildCage,cageGrid} from './calf-cage.js'
import {projectCalf} from './calf-projection.js'
import {calfMaterial,materialInput,readCover} from './calf-material.js'
import {calfSurface,skinInput} from './calf-surface.js'
import {tissueInput,tissueMesh} from './tissue-mesh.js'

const values=a=>input(Float64Array,a)

const bindings=new WeakMap()
export function solidInput(field){
  const data=bindings.get(field)
  if(!data)throw RangeError('Unbound calf volume')
  return data
}

function movingShape(leg,{sides=14,rows=12}={}){
  return sampleCage(leg,leg.padding??0,sides,rows,true)
}

function surface(leg,cage,fit){
  if(!fit)return
  const skin=calfSurface(leg,cage,fit)
  if(!skin)return
  const keys=fit.modes.map((_,i)=>'solid'+i)
  const read=drive=>Float64Array.from(keys,k=>drive?.[k]??0)
  const displace=drive=>skin.displace(read(drive),1)
  return {skin,keys,read,displace}
}

// Cached drives already encode the displacement. Fit just the basis,
// optionally off the UI thread; never integrate another frame.
export function calfReplay(leg){
  const shape=movingShape(leg)
  const finish=(fit=projectCalf(buildCage(shape),true))=>surface(leg,cageGrid(shape),fit)??null
  return {shape,finish}
}

function operators({n,M,B,passive,activation,loads}){
  const data=new Float64Array(10*n*n+75*n)
  let k=0
  for(const field of [M,B,passive,...activation,...loads]){
    data.set(field,k)
    k+=field.length
  }
  if(k!==data.length)throw RangeError('Invalid calf operators')
  return data
}

// Keep the editable node weights on the host. Blood advances the
// predictor, nonlinear correction and unpressed reference together.
export function calfSolid(leg,options){
  const cage=buildCage(movingShape(leg,options))
  const fit=projectCalf(cage)
  const projection=surface(leg,cage,fit)
  if(!projection)return
  const {skin,keys,read,displace}=projection,{n}=fit
  const {residual}=skinInput(skin)
  const material=calfMaterial(cage,fit)
  const {plan,modes}=materialInput(material)
  const {plan:topology,state}=tissueInput(tissueMesh(cage.nodes,cage.cells))
  const matrices=operators(fit),weights=new Float64Array(8*cage.nodes.length)
  function frame(data,k){
    const drive={}
    for(let i=0;i<n;i++)drive[keys[i]]=data[k+i]
    return {drive,velocity:data.slice(k+n,k+2*n)}
  }
  function solveFrame({activation,strain,acceleration=[0,0,0],dt=0,previous,stiffness=1,
    damping=22,probe,iterations=1,reference},playback){
    const history=new Float64Array(4*n)
    if(previous){
      history.set(read(previous.drive))
      if(previous.velocity)history.set(previous.velocity,n)
    }
    if(reference){
      history.set(read(reference.drive),2*n)
      if(playback&&reference.velocity)history.set(reference.velocity,3*n)
    }
    for(let i=0;i<cage.nodes.length;i++){
      const row=cage.nodes[i].weights
      if(row.length!==8)throw RangeError('Invalid calf region weights')
      weights.set(row,i*8)
    }
    const patch=probe&&skin.patch(probe)
    const load=patch?.center?[...patch.load,...patch.center]:patch?.load??[]
    const flags=(previous?1:0)+(reference?2:0)+(probe?4:0)+(probe?.force!=null?8:0)+(playback?16:0)
    const controls=[dt,stiffness,damping,iterations,...acceleration,flags,
      probe?.radius??.027,probe?.force??0,probe?.depth??0]
    const data=new Float64Array(22+4*n)
    invoke(engine.humanoit_fitted_solid,values(plan),values(modes),values(matrices),values(weights),
      values(topology),values(state),values(residual),values(strain),values(activation),values(controls),
      values(history),values(load),output(Float64Array,data))
    const result=frame(data,22)
    const contact=data[15]?{force:data[16],compliance:data[17],series:data[18],vertex:probe.vertex,
      travel:data[19],center:data[20]}:undefined
    result.cover={...readCover(data),steps:data[9],energy:data[10],decrease:data[11],residual:data[12],
      scale:data[13],contact,volume:data[14]}
    if(data[21])result.unpressed=frame(data,22+2*n)
    return result
  }
  function advance(activity,acceleration,dt,previous,stiffness,damping,probe){
    if(probe&&!skin.has(probe.vertex))probe=null
    return solveFrame({...activity,acceleration,dt,previous,stiffness,damping,probe,reference:previous?.unpressed},true)
  }
  const solve=input=>solveFrame(input,false)
  const inspect=drive=>material.inspect(read(drive),true)
  const field={advance,displace,solve,inspect,cage,rest:fit.rest,n}
  bindings.set(field,{...skinInput(skin),read})
  return field
}
