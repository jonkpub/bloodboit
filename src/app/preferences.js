import {request} from '../blood.js'

// Preserve existing local preferences across the rebrand.
const prefix='forma.ui.'
export function pref(key,initial){try{return JSON.parse(localStorage.getItem(prefix+key))??initial}catch{return initial}}
export function setPref(key,value){try{localStorage.setItem(prefix+key,JSON.stringify(value))}catch{}}

export const textureSizes=[[512,'512 px'],[1024,'1K'],[2048,'2K'],[4096,'4K']]
export const captureSizes=[[0,'Viewport resolution'],[2048,'2K · 2048 px'],[3840,'4K · 3840 px'],[6144,'6K · 6144 px']]
export const units={cm:'Centimetres',mm:'Millimetres',in:'Inches'}
export function preference(key){
  return request('workspace.preference',{key,value:pref(key,null)})??undefined
}

// Unlike incidental UI state, explicit saves must report write failures.
// Restore only our own writes if a later key or the local key service fails.
export async function savePreferences(changes,saveKeys){
  const written=[]
  try{
    for(const [key,value] of Object.entries(changes)){
      const name=prefix+key,previous=localStorage.getItem(name),next=JSON.stringify(value)
      localStorage.setItem(name,next)
      written.push({name,previous,next})
    }
    if(saveKeys)await saveKeys()
  }catch(error){
    for(const {name,previous,next} of written.reverse()){
      if(localStorage.getItem(name)!==next)continue
      if(previous===null)localStorage.removeItem(name)
      else localStorage.setItem(name,previous)
    }
    throw error
  }
}
