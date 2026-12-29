import {readRuntime} from '../epic/package-reader.js'
import records from './sources.json' with {type:'json'}
import {engine,request,withBytes,withText,receive} from '../blood.js'
import {response,view,decoder} from './transfer.js'

// Source files are optional. Only read one after the preset and kind are
// resolved against the installed revision index.
const hashes=Object.entries(records).map(([file,digest])=>({file,digest}))
export const originalName=(id,kind)=>typeof id==='string'&&typeof kind==='string'
  ?request('state.name',{hashes,id,kind}):null

export async function fingerprint(data){
  return withBytes(view(data),(ptr,len)=>receive(64,
    (out,n)=>engine.humanoit_state_fingerprint(ptr,len,out,n),
    digest=>decoder.decode(digest),()=>Error('Invalid fingerprint response.')))
}
export async function originalBytes(preset,type){
  if(typeof preset!=='string'||typeof type!=='string')return null
  const target=request('state.target',{hashes,preset,kind:type})
  if(!target)return null
  const raw=await readRuntime(target.key)
  return withText(target.file,(fp,fl)=>withText(target.digest,(dp,dl)=>withBytes(raw,(rp,rl)=>
    receive(Math.max(1024,raw.length+64),
      (out,n)=>engine.humanoit_state_original_bytes(fp,fl,dp,dl,rp,rl,out,n),
      result=>response(result).slice(),()=>Error('Invalid Creator state.')))))
}
