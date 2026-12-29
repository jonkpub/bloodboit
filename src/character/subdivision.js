import {character} from './engine.js'

const inputs=(parents,starts)=>({
  parents:parents.map(({center,corners,mids})=>({center,corners:Array.from(corners),mids:Array.from(mids)})),
  starts:starts?Array.from(starts):null,
})
export function subdivide(parents,starts){
  return new Uint32Array(character('subdivision',inputs(parents,starts)))
}
export function assemble({base,baseIndex},parents,starts){
  const surface={base:Array.from(base),base_index:Array.from(baseIndex)}
  const {quads,diagonal,counts}=character('subdivision',{...inputs(parents,starts),surface})
  return {quads:new Uint32Array(quads),diagonal:new Uint8Array(diagonal),counts}
}
