import {engine,input,inOut,invoke} from '../blood.js'

// Profile offsets are in mm. Optional fifth entry sets the minimum. Each row names
// the measurement whose pin disables its automatic adjustment.
export const neckSections=[
  ['throatTop','Under the jaw',10,10],
  ['throatBase','Lower throat',12,9],
  ['neckChest','Throat to collarbone',14,9],
  ['collarChest','Collarbone to chest',12,9],
  ['napeTop','Skull to nape',10,10],
  ['napeMid','Middle nape',12,10],
  ['napeBase','Nape to shoulders',14,9],
  ['neckBack','Shoulders to upper back',14,9],
  ['napeSlope','Nape slope',15,9,0],
  ['trapezius','Trapezius height',22,23,-6],
  ['shoulderBlade','Shoulder blade depth',12,21]
]

export function shapeNeck(anchor,p,config){
  const values=new Float64Array(neckSections.length)
  for(let i=0;i<neckSections.length;i++)values[i]=config[neckSections[i][0]]
  if(!values.some(Boolean))return
  if(!anchor||!p)throw RangeError('Invalid mesh dimensions or indices.')
  invoke(
    engine.humanoit_survey_shape_neck,
    input(Float32Array,anchor),
    inOut(Float32Array,p),
    input(Float64Array,values)
  )
}

// Face presets can change the head's seat without overwriting the body's
// landmark offsets. Length is in mm, width in percent of the local span.
export const neckFitControls=[
  {id:'length',label:'Neck length',min:-32,max:20,unit:'mm'},
  {id:'width',label:'Neck width',min:-18,max:18,unit:'%'}
]

export function checkNeckFit(fit){
  if(fit===undefined)return
  if(!fit||typeof fit!=='object'||Array.isArray(fit))throw Error('Invalid face neck fit')
  let hasLength=false,length=0,hasWidth=false,width=0
  for(const [key,v] of Object.entries(fit)){
    if(key==='length'){
      hasLength=true
      length=Number.isFinite(v)?v:NaN
    }else if(key==='width'){
      hasWidth=true
      width=Number.isFinite(v)?v:NaN
    }else throw Error('Invalid face neck fit')
  }
  const flags=(hasLength?1:0)|(hasWidth?2:0)
  if(!engine.humanoit_survey_check_neck_fit(flags,length,width))
    throw Error('Invalid face neck fit')
}
