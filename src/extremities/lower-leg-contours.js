import {collect,engine,inOut,input,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)
const names=['medial','lateral','soleus','anterior']
const read=(a,i,n)=>Array.from(a.subarray(i,i+n))

// Rows are shared by the preview and the inspector. Read them once,
// retaining editable arrays for the rig and structured worker transfers.
function landmarks(){
  const data=collect(engine.humanoit_contour_paths,Float64Array,384)
  const [medial,lateral,soleus,anterior,lateralShin]=data
  let k=5
  function rows(){
    return Array.from({length:data[k++]},()=>{const r=read(data,k,5);k+=5;return r})
  }
  const paths={soleus:rows(),medial:rows(),lateral:rows(),anterior:rows(),outer:rows(),achilles:rows()}
  const shinBones=[['bone','Tibia','',rows()],['bone','Fibula','fibula',rows()]]
  return {paths,shinBones,calfPeaks:{medial,lateral,soleus,anterior,lateralShin}}
}
export const {paths,shinBones,calfPeaks}=landmarks()
export const insertionSteps=-paths.achilles[0][0]

export function station(id,t,offsets){
  if(!offsets)return t
  return engine.humanoit_contour_station(names.indexOf(id),t,offsets.medial,offsets.lateral,offsets.soleus)
}

export function calfLayout(offsets){
  if(!offsets)return {paths,peaks:calfPeaks}
  const fitted={...paths},peaks={...calfPeaks}
  for(const id of ['medial','lateral','soleus']){
    fitted[id]=paths[id].map(([h,...v])=>[100*station(id,h/100,offsets),...v])
    peaks[id]=station(id,peaks[id],offsets)
  }
  return {paths:fitted,peaks,offsets}
}

export function contourInput({paths:rows,peaks}){
  const data=[...names.map(id=>peaks[id]),...names.map(id=>rows[id].length)]
  for(const id of names)for(const row of rows[id])data.push(...row)
  return values(data)
}

export function profile(rows,t){
  const out=new Array(4)
  invoke(engine.humanoit_fitted_profile,values(rows.flat()),t,output(Float64Array,out))
  return out
}

export function calfCover(t,b){
  return engine.humanoit_calf_cover(t,b)
}

export function calfShape(t,a,b,layout=calfLayout()){
  const out=new Array(3)
  invoke(engine.humanoit_fitted_shape,contourInput(layout),t,a,b,+!!layout.offsets,output(Float64Array,out))
  return out
}

export function contourFields(data,k){
  const [innerRim,outerRim,lip,shift,outerMix,channel,tibial,strap,fibular,longus,brevis,rock,
    ankle,inner,outer,deep,cord,front,side,planes]=data.subarray(k,k+20)
  return {innerRim,outerRim,lip,shift,outerMix,channel,tibial,strap,fibular,longus,brevis,rock,
    ankle,inner,outer,deep,cord,front,side,planes}
}

export function surfaceModes(t,a,b,layout){
  const data=new Float64Array(23)
  invoke(engine.humanoit_fitted_contour,contourInput(layout),t,a,b,output(Float64Array,data))
  return {staticModes:read(data,0,3),activeModes:contourFields(data,3)}
}

export function calfEdits(controls){
  const data=controls.flatMap(c=>[c?.calfMedialLength||0,c?.calfLateralLength||0,c?.soleusHeight||0,
    c?.calfFat||0,c?.calfMass||0])
  const out=new Float64Array(data.length)
  invoke(engine.humanoit_calf_edits,values(data),output(Float64Array,out))
  const calfOffsets=[],calfPadding=[],skeleton=[]
  for(let k=0;k<out.length;k+=5){
    const [medial,lateral,soleus,pad,flags]=out.subarray(k,k+5)
    calfOffsets.push(flags&1?{medial,lateral,soleus}:null)
    calfPadding.push(pad)
    skeleton.push(!!(flags&2))
  }
  return {calfOffsets,calfPadding,skeleton}
}

export function shapeLeg({points,basis},offsets,mass,padding,positions,core){
  const sites=new Float64Array(4*points.length)
  for(let i=0;i<points.length;i++){
    const {k,t,a,b}=points[i]
    sites.set([k,t,a,b],4*i)
  }
  const axes=[...basis.out,...basis.front,basis.length,mass,padding]
  invoke(engine.humanoit_shape_leg,values(sites),values(axes),contourInput(calfLayout(offsets)),+!!offsets,
    inOut(Float64Array,positions),inOut(Float64Array,core??[]))
}
