// Keep editor keys (and explicit zero overrides) at the boundary. Only the
// requested controls travel with this operation, never a whole character.
const names=new Map()
function field(id){
  if(!names.has(id))names.set(id,id.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()))
  return names.get(id)
}

export function digitValues(source,keys){
  const out={}
  for(const id of keys){
    const value=source?.[id]
    if(Number.isFinite(value))out[field(id)]=value
  }
  return out
}

export function digitSettings(digits,keys){
  return {shared:digitValues(digits,keys),left:digitValues(digits?.left,keys),
    right:digitValues(digits?.right,keys)}
}

export function fromValues(values,keys){
  const out={}
  for(const id of keys){
    const value=values?.[field(id)]
    if(value!=null)out[id]=value
  }
  return out
}
