import {collect,engine,input,inOut,invoke,output} from '../blood.js'
import {gapKeys} from './foot-shape-controls.js'

const controlKeys=['toeGapScale',...gapKeys,'toeBaseFullness','footFat','toesLength','toesPulp','toesFullness']
const patches=new WeakMap()
const values=a=>input(Float64Array,a)

function weights(points){
  const rows=new Float64Array(6*points.length)
  for(const [i,{k,parts}] of points.entries()){
    rows[i*6]=k
    for(const [d,w] of parts){
      if(!Number.isInteger(d)||d<0||d>=5)throw RangeError('Invalid toe influence.')
      rows[i*6+1+d]=w
    }
  }
  return rows
}

export function applyToeGaps(site,c,positions,joints,across,triangles,fitted=false){
  const factors=new Float64Array(4)
  invoke(engine.humanoit_gap_settings,values(controlKeys.map(key=>c[key]??0)),+!!fitted,
    output(Float64Array,factors))
  if(!factors[0])return
  if(!patches.has(site)){
    const skin=weights(site.vertices),bones=weights(site.joints)
    const order=collect(engine.humanoit_bind_toe_gaps,Uint32Array,6+skin.length,
      values(positions),input(Uint32Array,triangles),values(skin))
    patches.set(site,{skin,bones,order})
  }
  const {skin,bones,order}=patches.get(site)
  invoke(engine.humanoit_apply_toe_gaps,input(Uint32Array,order),values(skin),values(bones),
    values([across.x,across.y,across.z]),values(factors),inOut(Float64Array,positions),inOut(Float64Array,joints))
}
