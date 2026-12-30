import {collect,engine,input,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)
const components=(a,k,n)=>Array.from(a.subarray(k,k+n))
const dimensions=(sides,rows)=>{
  if(!Number.isInteger(sides)||!Number.isInteger(rows)||sides<3||rows<1||sides>64||rows>64)
    throw RangeError('Invalid calf grid dimensions')
}

// The inspector worker receives only the sampled sections. The main
// thread and worker both build the full cage in Blood.
export function sampleCage({basis,section,layout},padding,sides,rows,sliding=false){
  dimensions(sides,rows)
  const schedule=collect(engine.humanoit_cage_stations,Float64Array,rows+6,sides,rows,+!!sliding)
  const levels=Array.from(schedule.subarray(0,schedule.length-rows-1))
  const sections=Array.from(schedule.subarray(levels.length),t=>[t,section(t),section(t,true)])
  return {sides,rows,levels,sections,sliding,length:basis.length,layout,padding}
}

export function calfCage(leg,padding,sides,rows,sliding=false){
  return buildCage(sampleCage(leg,padding,sides,rows,sliding))
}

export function buildCage(shape){
  const {levels,sections,sliding,length,layout,padding}=shape
  const {node,sides,rows,rings,embed}=cageGrid(shape)
  const paths=['medial','lateral','soleus','anterior'].map(id=>layout.paths[id])
  const curves=paths.map(path=>path.length)
  for(const path of paths)for(const row of path)curves.push(...row)
  const samples=[]
  for(const [t,flesh,bone] of sections)samples.push(t,...flesh,...bone)
  const stride=sliding?13:9,count=(rows+1)*sides*rings
  const data=collect(engine.humanoit_fitted_cage,Float64Array,count*stride+rows*sides*(rings-1)*30,
    values([sides,rows,+!!sliding,length,padding??0]),values(levels),values(samples),values(curves))
  const nodes=[],cells=[]
  let k=0
  for(let i=0;i<count;i++,k+=stride){
    const flags=data[k+4]
    nodes.push({position:components(data,k,3),ring:data[k+3],weights:components(data,k+5,stride-5),
      skin:!!(flags&1),fascia:!!(flags&2),fixed:!!(flags&4)})
  }
  for(;k<data.length;k+=5){
    const flags=data[k+4]
    cells.push({ids:components(data,k,4),cover:!!(flags&1),glide:!!(flags&2),braced:!!(flags&4)})
  }
  return {nodes,cells,node,embed,sides,rows,rings}
}

export function embedCage({sides,rows,rings},points){
  const sites=new Float64Array(3*points.length)
  for(const [i,{t,a,b}] of points.entries())sites.set([t,a,b],3*i)
  const data=new Float64Array(8*points.length)
  invoke(engine.humanoit_grid_embed,sides,rows,rings,values(sites),output(Float64Array,data))
  return points.map((_,i)=>({ids:components(data,8*i,4),w:components(data,8*i+4,4)}))
}

export function cageGrid({sides,rows,levels}){
  dimensions(sides,rows)
  const rings=levels.length
  if(rings<2||rings>8)throw RangeError('Invalid calf ring count')
  const grid={sides,rows,rings}
  const node=(j,i,r)=>engine.humanoit_grid_node(sides,rings,j,i,r)
  const embed=pt=>embedCage(grid,[pt])[0]
  return {node,embed,sides,rows,rings}
}
