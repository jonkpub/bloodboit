import {character,metadata} from './engine.js'

// The editor and native exporter use the same ordered channel table.
export const expressionNames=metadata.expressions
export function bindExpressions(controls,actions){
  const rows=Object.entries(actions??{}).map(([name,data])=>{
    if(!Array.isArray(data))throw Error('Invalid expression '+name)
    if(!data.every(row=>Array.isArray(row)&&row.every(Number.isFinite)))throw Error('Invalid expression input.')
    return {name,rows:data}
  })
  const result=character('expressions',{controls,actions:rows})
  return result.map(({name,channels})=>({name,channels:Object.fromEntries(channels.map(c=>[c.name,c.amount]))}))
}
