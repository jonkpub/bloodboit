import {character} from './engine.js'

export function neckPortrait(card,originMesh,count){
  const {fit}=card,band=fit.neckTransition
  if(band===undefined)return card
  if(!band||Object.hasOwn(fit,'gains')||!Number.isSafeInteger(count)||!Number.isFinite(band.split)||
     !Array.isArray(band.ids)||!Array.isArray(band.weights))throw Error('Invalid neck transition')
  const {version,split,ids,weights}=band
  let gains
  try{
    gains=character('neck',{card:{fit:{neck_transition:{version,split,ids,weights}}},
      mesh:Array.from(originMesh).slice(0,3*count),count})
  }catch(error){
    if(error.message.startsWith('Invalid engine request')){
      if(!weights.every(Number.isFinite))throw Error('Invalid neck influence')
      if(!ids.every(Number.isFinite))throw Error('Invalid neck partition')
      if(!originMesh.every(Number.isFinite))throw Error('Invalid neck height')
      throw Error('Invalid neck transition')
    }
    throw error
  }
  return {...card,fit:{...fit,gains}}
}
