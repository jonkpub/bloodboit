import {engine,invoke,output,request} from '../blood.js'

const {palette_size,palette_limit}=request('digitpanel.settings')
export function lashPalette(size){
  if(!Number.isInteger(size)||size<0||size>palette_limit)throw RangeError('Invalid lash palette size.')
  const pixels=new Uint8ClampedArray(size*size*4)
  invoke(engine.humanoit_lash_palette,size,output(Uint8Array,pixels))
  return pixels
}

let preview
export function lashPaletteURL(){
  if(preview)return preview
  const size=palette_size,canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  canvas.getContext('2d').putImageData(new ImageData(lashPalette(size),size,size),0,0)
  return preview=canvas.toDataURL()
}
