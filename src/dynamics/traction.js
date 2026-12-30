import {engine,input,invoke,output} from '../blood.js'

export function makePressureField(){
  return function pressureField(surface,triangles,traction,out){
    invoke(engine.humanoit_traction,input(Float64Array,surface),input(Uint32Array,triangles),
      input(Float64Array,traction),output(Float64Array,out))
    return out
  }
}
