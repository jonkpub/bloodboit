// Column order and Float64 precision match the native Blood fitter.
import {engine,input,output,invoke} from '../../blood.js'

const numbers=values=>input(Float64Array,values)

export function step(cols,rhs,x,params,penalty){
  const n=x.length,m=rhs.length
  if(n>2048||cols.length!==n||params.length!==n||n*m>32_000_000)
    throw RangeError('Invalid fitting system dimensions.')
  const columns=new Float64Array(n*m),bounds=new Float64Array(2*n),delta=new Float64Array(n)
  for(let i=0;i<n;i++){
    if(cols[i].length!==m)throw RangeError('Mismatched fitting column.')
    columns.set(cols[i],i*m)
    bounds[2*i]=params[i].lo
    bounds[2*i+1]=params[i].hi
  }
  invoke(engine.humanoit_fit_step,numbers(columns),numbers(rhs),numbers(x),numbers(bounds),
    penalty,output(Float64Array,delta))
  return delta
}

export function folded(triangles,before,after,vertexCount=24049){
  let result
  invoke((...args)=>{
    result=engine.humanoit_fit_folded(...args)
    return true
  },input(Uint32Array,triangles),numbers(before),numbers(after),vertexCount)
  return !!result
}
