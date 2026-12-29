// The bind cache belongs to the rest mesh. Blood computes its sparse
// material points and applies the posed wrist frame to each displacement.
import {engine,input,output,invoke} from '../blood.js'

const floats=data=>input(Float64Array,data)

function bind(rest,site){
  let rows=new Float64Array(4096)
  for(let pass=0;pass<2;pass++){
    let n
    invoke((...args)=>{
      n=engine.humanoit_wrist_bind(...args)
      return n>=0&&n%5===0&&n<=5*rest.positions.length/3
    },floats(rest.positions),floats(rest.joints),floats(rest.rotations),
      input(Int32Array,site.ids),site.sign,output(Float64Array,rows))
    if(n<=rows.length)return {rows:rows.slice(0,n),deltas:new Float64Array(3*n/5)}
    rows=new Float64Array(n)
  }
  throw Error('Inconsistent wrist patch size.')
}

export function createWristRelief({jointNames}){
  const sides=['left','right'].map((side,i)=>{
    const tag=i?'_r':'_l'
    const ids=Int32Array.from(['hand','lowerarm','thumb_01','thumb_02'],key=>jointNames.indexOf(key+tag))
    return {side,sign:i?-1:1,ids,cache:new WeakMap()}
  }).filter(({ids})=>ids[0]>=0&&ids[1]>=0)
  return function relieve(out,values,rest){
    const p=out?.positions
    if(!values||!p?.length||p.length!==rest?.positions?.length||p===rest.positions)return out
    if(p.buffer&&p.buffer===rest.positions.buffer)return out
    if(!rest.joints||!rest.rotations||!out.joints||!out.rotations)return out
    for(const site of sides){
      const amount=values[site.side]?.wristSupport??values.wristSupport
      if(!Number.isFinite(amount)||amount<=0)continue
      if(!site.cache.has(rest))site.cache.set(rest,bind(rest,site))
      const {rows,deltas}=site.cache.get(rest)
      if(!rows.length)continue
      let active
      invoke((...args)=>{
        active=engine.humanoit_wrist_deltas(...args)
        return true
      },floats(rows),floats(rest.joints),floats(rest.rotations),floats(out.joints),floats(out.rotations),
        input(Int32Array,site.ids),site.sign,amount,output(Float64Array,deltas))
      if(active)for(let i=0,k=0;i<rows.length;i+=5,k+=3){
        const j=rows[i]
        p[j]+=deltas[k];p[j+1]+=deltas[k+1];p[j+2]+=deltas[k+2]
      }
    }
    return out
  }
}
