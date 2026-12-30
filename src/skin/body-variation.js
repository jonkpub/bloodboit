import {engine,invoke,output} from '../blood.js'
import {mapSize} from './face-map.js'

// A periodic field of z slices, separated by a one-pixel gutter. The UV
// baker and the live material share the same texture.
const tiles=8,pitch=mapSize/tiles,n=pitch-2
let tile
export function bodyPatchMap(){
  if(!tile){
    const bytes=new Uint8Array(mapSize*mapSize*4)
    invoke(engine.humanoit_skin_patch,output(Uint8Array,bytes))
    tile=bytes
  }
  return tile
}

export const bodyPatchGLSL=`
uniform vec4 skinPatches;
vec3 patchSlice(vec2 xy,float z){
  vec2 tile=vec2(mod(z,${tiles}.),floor(z/${tiles}.));
  vec2 uv=(tile*${pitch}.+1.5+xy)/${mapSize}.;
  return textureLod(dermis,vec3(uv,2.),0.).rgb;
}
vec3 patchVolume(vec3 p){
  vec3 coord=mod(p,${n}.);
  float z=floor(coord.z);
  vec3 v=mix(patchSlice(coord.xy,z),patchSlice(coord.xy,mod(z+1.,${n}.)),fract(coord.z));
  return (v-128./255.)*6.6;
}
vec3 bodyVariation(vec3 p){
  // Avoid facial and neck skin. Keep the pattern on the same tissue
  // as it bends, irrespective of projection, seams or library tile size.
  float weight=1.-smoothstep(1.285,1.425,p.y);
  if(max(skinPatches.x,skinPatches.y)<=0.)return vec3(1.);
  vec3 q=p*skinPatches.z+vec3(.764,1.327,1.891)*skinPatches.w;
  float px=max(length(dFdx(q)),length(dFdy(q)));
  if(weight<=0.)return vec3(1.);
  // Rotate and decorrelate each octave. Fade it as its spacing drops
  // below a pixel, without lowering the contrast of larger patches.
  vec3 broad=patchVolume(q)*(.66*(1.-smoothstep(.45,1.6,px)));
  vec3 mid=patchVolume(2.61*q.zxy+16.77)*(.62*(1.-smoothstep(.17,.61,px)));
  vec3 fine=patchVolume(5.93*q.yzx+8.19)*(.44*(1.-smoothstep(.076,.27,px)));
  vec3 field=broad+mid.gbr+fine.brg;
  float pigment=clamp(field.r+.18*(field.b*field.b-.75),-2.8,2.8)*skinPatches.x;
  float flush=clamp(field.g+.22*field.g*field.b,-2.8,2.8)*skinPatches.y;
  return exp(-weight*(pigment*vec3(.082,.105,.124)+flush*vec3(-.018,.049,.033)));
}
`
