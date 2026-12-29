import {engine,input,invoke,output,receive,request,withText} from '../blood.js'
import {clips as catalog,loadClip} from './clip.js'
export const sequenceCatalog=catalog
export const templateIds=Object.keys(catalog)
export const playRate={min:.05,max:10,default:1}
const asset=(row,kind,custom)=>custom?.get(row)?.[kind]??catalog[row]?.[kind]
export function sequenceInfo(bodyId,faceId,custom){
  const body=asset(bodyId,'body',custom),face=asset(faceId,'face',custom)
  const main=body||face
  if(!main)return null
  const {frames,fps}=main
  return {body,face,frames,fps,length:main.length??(frames-1)/fps}
}
// Use the body when it exists, then
// the face. Sample both in seconds, without stretching one to fit the other.
export async function sequencePair(bodyId,faceId,custom,get=loadClip){
  const info=sequenceInfo(bodyId,faceId,custom)
  if(!info)throw Error('Select a body or face sequence.')
  const read=id=>custom?.get(id)?.clip??get(id)
  const bodyJob=info.body&&read(bodyId)
  const [body,face]=await Promise.all([bodyJob,info.face&&(faceId===bodyId&&bodyJob?bodyJob:read(faceId))])
  function sampler(options){
    const readBody=body?.sampler({...options,independent:true})
    const readFace=body&&body===face?readBody:face?.sampler({...options,independent:true})
    const zero=new Float32Array(263)
    const result={}
    return seconds=>{
      if(!Number.isFinite(seconds))throw Error('Invalid preview time.')
      const t=Math.max(0,Math.min(info.length,seconds))
      const a=readBody?.(t)
      const b=readFace===readBody?a:readFace?.(t)
      result.raw=b?.raw??zero
      result.rotations=a?.rotations
      result.translations=a?.translations
      result.scales=a?.scales
      return result
    }
  }
  return {...info,id:'creator-sequence',external:!!body?.external,bind:body?.bind,planted:body?.planted,sampler}
}
export function faceCSV(text,names,file='Face curves'){
  if(text.length>40e6)throw Error('Choose a CSV under 40 MB.')
  const bytes=withText(text,(source,len)=>withText(JSON.stringify(names),(channels,n)=>
    receive(Math.max(1024,Math.min(16e6,len*2)),
      (p,capacity)=>engine.humanoit_face_csv(source,len,channels,n,p,capacity),
      out=>out.slice(),()=>Error('Choose a CSV under 40 MB.'))))
  const {buffer}=bytes
  const view=new DataView(buffer)
  const frames=view.getUint32(0,true)
  if(!frames)throw Error(new TextDecoder().decode(bytes.subarray(4)))
  const width=view.getUint32(4,true)
  const times=new Float64Array(buffer,8,frames)
  const ids=new Uint32Array(buffer,8+frames*8,width)
  const data=new Float32Array(buffer,ids.byteOffset+ids.byteLength)
  const length=times[frames-1],fps=(frames-1)/length
  const face={asset:file,length,fps,frames}
  return {face,clip:{face,sampler(){
    const raw=new Float32Array(263)
    return t=>{
      let low=0,high=frames-1
      while(high-low>1){
        const j=(low+high)>>>1
        if(times[j]>t)high=j
        else low=j
      }
      const rows=data.subarray(low*width,(high+1)*width)
      invoke(engine.humanoit_face_blend,input(Float32Array,rows),input(Uint32Array,ids),
        (t-times[low])/(times[high]-times[low]),output(Float32Array,raw))
      return {raw}
    }
  }}}
}

export function faceCSVTemplate(names){
  return request('motioncapture.sequences.face_csv_template',{names})
}
