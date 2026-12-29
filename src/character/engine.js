import {invoke,request} from '../blood.js'

export const metadata=request('character.metadata')

export function character(operation,value){
  const result=request('character.'+operation,value)
  if(result?.error)throw Error(result.error)
  return result
}

// Compound mesh operations return an error code. Throw before copying any
// partial native output back to a caller-owned array.
export function checked(fn,errors,...fields){
  invoke((...args)=>{
    const code=fn(...args)
    if(code)throw Error(errors[code]??'Invalid character data')
    return true
  },...fields)
}
