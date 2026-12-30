// The native reader validates both skin formats and projects a portable
// look. Only named values cross the host boundary, even for a full project.
import {request} from '../blood.js'
import {skinLibrary} from './parameters.js'

const keys=request('skin.file_keys')
function transfer(operation,look,format){
  if(!look||typeof look!=='object')throw Error('Invalid skin file')
  const skin={}
  for(const key of keys){
    if(!Object.hasOwn(look,key))continue
    const v=look[key]
    if(v===undefined&&operation==='capture')continue
    // Keep malformed fields distinguishable from omitted legacy values.
    skin[key]=typeof v==='string'||typeof v==='boolean'||Number.isFinite(v)?v:v==null?null:{}
  }
  const result=request('skin.'+operation,{format,skin,library:Object.keys(skinLibrary)})
  if(result.error)throw Error(result.error)
  return result
}

export function skinValues(look){
  return transfer('capture',look)
}

export function readSkinFile({format,skin}){
  return transfer('file',skin,format)
}
