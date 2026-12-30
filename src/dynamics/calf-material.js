import {engine,input,inOut,invoke,output} from '../blood.js'
import {packModes} from './calf-fit.js'

const bindings=new WeakMap()
const values=a=>input(Float64Array,a)

export function materialInput(material){
  const data=bindings.get(material)
  if(!data)throw RangeError('Unbound calf material')
  return data
}

export function readCover(data){
  const [peak,mean,slip,minJ,maxJ,x,y,z,magnitude]=data
  return {peak,mean,slip,minJ,maxJ,volumeRatio:[x,y,z],magnitude}
}

export function calfMaterial({cells,rows,sides,rings},fit){
  const modes=packModes(fit,true),positions=fit.rest.slice()
  const planes=rows*sides,count=cells.length
  if(count>200000||planes>4096)throw RangeError('Invalid calf material dimensions')
  const plan=new Float64Array(4+7*count)
  plan.set([sides,rows,rings,count])
  for(const [i,{ids,cover,glide,braced,volume,bulk}] of cells.entries()){
    if(ids.length!==4)throw RangeError('Invalid calf material cell')
    plan.set(ids,4+i*5)
    plan[8+i*5]=(cover?1:0)+(glide?2:0)+(braced?4:0)
    plan[4+5*count+2*i]=volume
    plan[5+5*count+2*i]=bulk
  }
  function evaluate(q,size){
    const data=new Float64Array(size)
    invoke(engine.humanoit_fitted_material,values(plan),values(modes),values(q),
      inOut(Float64Array,positions),output(Float64Array,data))
    return data
  }
  function expand(q){
    return evaluate(q,1)[0]
  }
  function inspect(q,details=false){
    const data=evaluate(q,details?9+2*planes:9)
    const report=readCover(data)
    if(details)Object.assign(report,{positions:positions.slice(),
      sliding:data.slice(9,9+planes),pressures:data.slice(9+planes)})
    return report
  }
  const material={inspect,expand,positions}
  bindings.set(material,{plan,modes})
  return material
}
