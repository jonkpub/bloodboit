import {engine,input,inOut,invoke} from '../blood.js'

// Fitted controls can be doubles. Keep them wide until Blood rounds each
// product. Retain any unused tail in a caller-provided destination.
export function morph(rest,starts,channels,vectors,knobs,destination=new Float32Array(rest.length)){
  invoke(engine.humanoit_character_morph,input(Float32Array,rest),input(Uint32Array,starts),
    input(Uint32Array,channels),input(Float32Array,vectors),input(Float64Array,knobs),
    inOut(Float32Array,destination))
  return destination
}
