// The native skin format uses three channels at the neutral face-map size.
import {engine,input,invoke,output} from '../blood.js'

export const mapSize=384
const bytes=mapSize*mapSize*3
const encoded=mapSize*mapSize*4
const text=new TextDecoder('utf-8',{fatal:true})
const ascii=new TextEncoder()

export function packFaceMap(data){
  if(data.length!==bytes)throw Error('Incorrect face map size')
  const value=new Uint8Array(encoded)
  invoke(engine.humanoit_skin_pack_face,input(Uint8Array,data),output(Uint8Array,value))
  return text.decode(value)
}
export function unpackFaceMap(value){
  if(typeof value!=='string'||value.length!==encoded)throw Error('Invalid face map')
  const data=new Uint8Array(bytes)
  try{
    invoke(engine.humanoit_skin_unpack_face,input(Uint8Array,ascii.encode(value)),output(Uint8Array,data))
  }catch(error){
    throw Error('Invalid face map encoding',{cause:error})
  }
  return data
}
