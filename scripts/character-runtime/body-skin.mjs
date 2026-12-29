import {readArray} from '../../src/character/arrays.js'
import {balanceBind} from '../../src/character/skin-balance.js'
export {balanceBind}

export function installBodySkin({assets,body}){
  const spec=JSON.parse(assets.get('model.json'))
  if(spec.body.skinBalance!==undefined||!spec.rigVariation)throw Error('Expected a fitted body rig')
  const bytes=Buffer.from(assets.get('body.student')),span=spec.body.parameters.weights
  const values=readArray(bytes,span)
  if(span[1]<spec.body.layerBytes||span[0]!=='f4'||values.length!==body.weights.length||
     !values.every((v,i)=>v===body.weights[i]))throw Error('Stale body bind')
  const {fitted,summary}=balanceBind(body)
  bytes.set(new Uint8Array(fitted.buffer,fitted.byteOffset,fitted.byteLength),span[1])
  spec.body.skinBalance=1
  assets.set('body.student',bytes)
  assets.set('model.json',Buffer.from(JSON.stringify(spec)))
  return summary
}
