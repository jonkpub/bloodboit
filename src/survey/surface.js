import {engine,input,inOut,output,invoke} from '../blood.js'

export const surfaceControls=[
  ['shoulderSlope','Shoulder slope',-10,10],['shoulderLine','Collar to shoulder',-8,12],
  ['scapula','Shoulder blade contour',-12,32],['backArc','Upper back curve',-12,18],['underarm','Underarm curve',-5,7],['shoulderBlend','Shoulder smoothing',0,100,'%'],
  ['bustLift','Bust lift',-12,24],['bustSpan','Bust spacing',-14,26],
  ['bustDepth','Bust projection',-12,12],['bustFill','Upper fullness',-8,12],
  ['bustSize','Bust volume',-15,15,'%'],['chestSlope','Chest slope',-8,24],
  ['bustCurve','Bust curve',-6,14],['bustRound','Bust roundness',-6,18],
  ['chestBlend','Chest smoothing',0,100,'%'],['belly','Lower abdomen',-16,16],
  ['seatLift','Seat lift',-12,24],['seatDepth','Seat projection',-12,12],
  ['hipRound','Seat roundness',-6,18],['hipBlend','Hip to thigh transition',-6,16],
  ['seatBlend','Hip smoothing',0,100,'%'],['softness','Surface smoothing',0,100,'%']
]

// Sculpt only the surface. No change to the fitted skeleton or pose.
// Smoothing uses fixed neutral edge weights, independently per axis.
export function refineSurface(data,p,settings){
  if(!data||!data.anchor||!data.triangles||!p||!data.contours?.[2])
    throw RangeError('Invalid mesh dimensions or indices.')
  const values=new Float64Array(surfaceControls.length)
  for(let i=0;i<surfaceControls.length;i++){
    const id=surfaceControls[i][0],n=settings[id]??0
    values[i]=typeof n==='number'?n:NaN
  }
  const status=new Uint32Array(1)
  invoke(
    engine.humanoit_survey_refine_surface,
    input(Float32Array,data.anchor),
    input(Uint32Array,data.triangles),
    input(Uint32Array,data.contours[2].vertex),
    inOut(Float32Array,p),
    input(Float64Array,values),
    output(Uint32Array,status)
  )
  if(status[0]){
    const entry=surfaceControls[status[0]-1]
    throw Error('Invalid surface control '+(entry?entry[0]:'unknown'))
  }
}
