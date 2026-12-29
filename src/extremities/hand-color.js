import {request} from '../blood.js'

export const handColorGLSL=request('handdetail.hand_color_glsl',{})

export function handTone(color,detail,warmth){
  const out=request('handdetail.hand_tone',{
    r:color.r,g:color.g,b:color.b,
    saturation:detail?.saturation??0,lightness:detail?.lightness??0,cool:detail?.cool??0,
    warmth
  })
  if(out===null||out===undefined)throw Error('Invalid hand detail tone request.')
  return color.setRGB(out.r,out.g,out.b)
}
