import {character} from './engine.js'

export function dnaAttachment(slot,source){
  return character('attachment',{slot,source:source?{format:typeof source.format==='string'?source.format:null}:null})
}
