// One repeat covers 55 mm of skin in neutral space.
import {engine,invoke,output} from '../blood.js'

export function reliefTile(index=2,size=512){
  const n=size|0
  if(n<1||n>2048)throw RangeError('Invalid relief tile size.')
  const bytes=new Uint8Array(n*n*4)
  invoke(engine.humanoit_skin_relief,index|0,n,output(Uint8Array,bytes))
  return bytes
}
