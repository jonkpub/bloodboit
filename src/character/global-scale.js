import {engine} from '../blood.js'
import {metadata} from './engine.js'

export const globalSize=metadata.size
export function globalScale(state){
  const x=state?.globalScale
  return engine.humanoit_character_scale(typeof x==='number'?x:NaN)
}

export function fittedHeight(model){
  const {values}=model
  const height=engine.humanoit_character_height(values?.height??NaN,values?.[0]??NaN)
  return Number.isNaN(height)?values?.height??values?.[0]:height
}
