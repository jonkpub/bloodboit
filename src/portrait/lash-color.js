import {request} from '../blood.js'

// Material colors stay in linear RGB. The preview swatch applies sRGB.
export function lashColor({Melanin,Redness,DyeColor}){
  return request('digitpanel.lash.color',{melanin:Melanin,redness:Redness,dye:Array.from(DyeColor)})
}
