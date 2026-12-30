// Opposing triangle layers share a 3 mm grid in Blood. The editor keeps
// the fitted plan and receives the same pressure rows on every solve.
import {collect,engine,input,inOut,invoke,output} from '../blood.js'

const values=data=>input(Float64Array,data)

export function kneelPlan(body,rest,side){
  const slots=['calf','foot','thigh'].map(name=>body.jointNames.indexOf(`${name}_${side}`))
  const right=side==='r',padding=rest.calfPadding?.[+right]??0
  return collect(engine.humanoit_bind_kneel,Float64Array,Math.ceil(body.triangles.length/3)+12,
    values(body.anchor),input(Uint32Array,body.triangles),values(rest.positions),values(rest.joints),
    input(Int32Array,slots),+right,padding)
}

export function bindKneel(body,rest,side){
  const plan=kneelPlan(body,rest,side)
  const result=new Float64Array(6+9*plan[7])
  return function contact({positions,joints,seatMask},compliance=1,apply=false,braced=false,stiffness=1){
    const mode=(apply?1:0)|(braced?2:0)
    invoke(engine.humanoit_kneel_frame,values(plan),values(joints),compliance,stiffness,mode,
      apply?inOut(Float64Array,positions):values(positions),
      apply&&seatMask?inOut(Float64Array,seatMask):values([]),output(Float64Array,result))
    const [calf,heel,area,depth,lowerPeak,upperPeak]=result,rows=[]
    for(let k=6;k<result.length;k+=9){
      const row={force:result[k],guard:result[k+1],crest:result[k+2],plane:result[k+3],
        center:result[k+4],max:result[k+5],rear:result[k+6]}
      if(apply&&row.force){row.calf=result[k+7];row.thigh=result[k+8]}
      rows.push(row)
    }
    const patch={calf,heel,area,depth,rows}
    if(apply){patch.lowerPeak=lowerPeak;patch.upperPeak=upperPeak}
    return patch
  }
}
