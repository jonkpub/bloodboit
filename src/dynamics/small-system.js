// The lower triangle holds L; the caller can reuse its storage for
// multiple right-hand sides without retaining a WebAssembly allocation.
import {engine,input,inOut,invoke} from '../blood.js'

export function factor(a,n){
  if(!Number.isInteger(n)||n<0||a.length!==n*n)throw RangeError('Invalid stiffness dimensions')
  try{
    invoke(engine.humanoit_stiffness_factor,n,inOut(Float64Array,a))
  }catch(cause){
    throw RangeError('Non-positive stiffness pivot',{cause})
  }
  return a
}

export function substitute(l,b){
  if(l.length!==b.length*b.length)throw RangeError('Invalid stiffness dimensions')
  invoke(engine.humanoit_stiffness_solve,input(Float64Array,l),inOut(Float64Array,b))
  return b
}
