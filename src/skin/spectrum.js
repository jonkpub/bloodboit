// The material uses the same absorption model as native color matching.
import {engine,invoke,input,output} from '../blood.js'

export function spectralGain(s,red){
  const rgb=new Array(3)
  const values=[s.skinMelanin,s.skinPheo,s.skinEpidermis,s.skinBlood,s.skinOxygen,s.skinWarmth,s.skinOlive]
  invoke(engine.humanoit_skin_gain,red,input(Float64Array,values),output(Float64Array,rgb))
  return rgb
}
