import {engine,inOut,input,invoke,request} from '../blood.js'
import {libraryItems} from '../../services/content-catalog.mjs'

// One schema for native projects, the material and both inspector layouts.
const schema=request('skin.schema')
const limits=new Float64Array(schema.limits)
export const {groups:skinGroups,tones,finishes,views,surface:surfaceIds,vectors:surfaceVectors}=schema
export const skinControls=skinGroups.flatMap(g=>g.controls)
for(const c of skinControls)c.choices??=undefined
export const skinDefaults=Object.fromEntries(skinControls.map(c=>[c.id,c.default]))

const identity=skinGroups.filter(g=>g.fidelity).flatMap(g=>g.controls)
export function validateSkinIdentity(look){
  const values={}
  for(const {id} of identity){
    if(!Object.hasOwn(look,id))continue
    values[id]=Number.isFinite(look[id])?look[id]:null
  }
  const error=request('skin.validate',values)
  if(error)throw Error(error)
}

export function readSkin(look){
  const fields=new Float64Array(skinControls.length)
  for(let i=0;i<fields.length;i++){
    const v=look[skinControls[i].id]
    fields[i]=Number.isFinite(v)?v:NaN
  }
  invoke(engine.humanoit_skin_read,input(Float64Array,limits),inOut(Float64Array,fields))
  const result={}
  for(let i=0;i<fields.length;i++)result[skinControls[i].id]=fields[i]
  return result
}

export function applyFinish(look,key){
  Object.assign(look,request('skin.finish',{name:typeof key==='string'?key:''}))
}

// Keep catalog references intact for download, attribution and sharing.
const items=libraryItems.filter(item=>item.kind==='skin')
const catalog=request('skin.library',{items:items.map(({id,kind,title,distributable})=>
  ({id,kind,title,distributable:distributable!==false}))})
export const skinSamples=new Map(catalog.samples.map(({id,item,gray,label})=>
  [id,{item:items.find(i=>i.id===item.id),gray,label}]))
export const skinLibrary=catalog.labels

export function libraryId(id){
  if(id===undefined)return 'procedural'
  if(typeof id!=='string'||!Object.hasOwn(skinLibrary,id))throw Error('Unknown skin library item.')
  return id
}
