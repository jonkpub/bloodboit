import {globalScale,fittedHeight} from '../character/global-scale.js'
import {surveyReport} from '../survey/index.js'
import {engine,invoke,input,output,request} from '../blood.js'

// Pass the live values and the original solver limits separately. Both
// automation and CSV export use the same Blood measurement rows.
export function measurementRows({body:b,s,model:m,bounds},diagnostics){
  const controls=b.controls.map(c=>({
    id:String(c.id),group:c.group,label:c.label,metric:!!c.metric,diagnostic:!!c.diagnostic,
    min:c.min,max:c.max,lower:bounds[c.id]?.min,upper:bounds[c.id]?.max,
    target:s.targets[c.id],fitted:(m.creatorValues||m.values)[c.id],value:m.values[c.id]
  }))
  const face=b.head?b.head.measure(m).map(({id,label,value})=>({id:String(id),label,value})):[]
  const survey=s.engine==='epic'?surveyReport(b,m,{diagnostics}).map(({id,label,status,unit,value})=>
    ({id:String(id),label,status,unit,value})):[]
  const rows=request('workspace.measurements',{controls,face,survey,scale:globalScale(s),height:fittedHeight(m)})
  // Preserve the difference between a missing control property and a null
  // cell on calculated rows, which the JavaScript API exposes to callers.
  controls.forEach((c,i)=>{
    if(c.group===undefined)rows[i].group=undefined
    for(const k of ['min','max','fitted','value'])if(rows[i][k]==null&&c[k]===undefined)rows[i][k]=undefined
  })
  return rows
}

export function measurementReport(ctx){
  const diagnostics={},measurements=measurementRows(ctx,diagnostics),landmarks=[]
  const {body,model,library,s}=ctx
  for(const [key,[x,y,z]] of Object.entries(diagnostics.landmarks??{}))
    landmarks.push({id:'survey.'+key,label:key,x,y,z})
  const descriptors=[],samples=[]
  function vertex(id,label,index){
    if(Number.isInteger(index)&&index>=0&&index*3+2<model.positions.length){
      descriptors.push({id,label})
      samples.push(index,index,index,1,0,0)
    }
  }
  for(const [id,index] of Object.entries(library?.landmarks??{}))vertex('region.'+id,id,index)
  for(const [key,entry] of Object.entries(body.landmarks??{})){
    if(typeof entry==='number')vertex('body.'+key,key,entry)
    else for(const [name,index] of Object.entries(entry))vertex('body.'+key+'.'+name,key+' '+name,index)
  }
  for(const {name,index,anchor} of body.keypoints??[]){
    if(!anchor)vertex('body.'+name,name,index)
    else{
      const [i,j,k,a,b,c]=anchor
      descriptors.push({id:'body.'+name,label:name})
      samples.push(i,j,k,a,b,c)
    }
  }
  for(const {id,label,vertex:index} of body.head?.markers(s.head)??[])vertex('face.'+id,label,index)
  if(samples.length){
    const coords=new Float64Array(descriptors.length*3)
    invoke(engine.humanoit_landmarks,input(Float64Array,model.positions),input(Float64Array,samples),output(Float64Array,coords))
    descriptors.forEach(({id,label},i)=>landmarks.push({id,label,x:coords[3*i],y:coords[3*i+1],z:coords[3*i+2]}))
  }
  return {measurements,landmarks,space:'posed',unit:'mm',up:'Y'}
}
