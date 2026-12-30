import {collect,engine,input,invoke,output} from '../blood.js'
import {contourInput} from './lower-leg-contours.js'

const values=a=>input(Float64Array,a)
const count=65,columns=8,stride=1+columns*count
const outputs=3*count*3

export function muscleDrive(drive,key,layer){
  if(key==='gastro'&&layer==='medial')return drive.medial??drive.gastro
  if(key==='gastro'&&layer==='lateral')return drive.lateralHead??drive.gastro
  return drive[key]??0
}

export function fibreSample(layer,t,key){
  const k=engine.humanoit_fibre_coordinate(t),i=Math.min(count-2,Math.floor(k))
  return engine.humanoit_fibre_mix(layer.rows[i][key],layer.rows[i+1][key],k-i)
}

function sampleSections(section,contours){
  const stations=new Float64Array(3*count)
  invoke(engine.humanoit_fibre_stations,contours,output(Float64Array,stations))
  const rows=[]
  for(const t of stations)rows.push(...section(t))
  return rows
}

function controls(d,length,area,glide){
  return values([d.gastro??0,d.soleus??0,d.achilles??0,d.anterior??0,d.lateral??0,d.slide??0,
    +(d.medial!=null),d.medial??d.gastro??0,d.lateralHead??d.gastro??0,d.longus??d.lateral??0,d.brevis??d.lateral??0,
    d.medialTravel??0,d.lateralTravel??0,d.soleusTravel??0,d.free??1,d.taut??d.achilles??0,
    d.reach??0,d.out??0,d.front??0,length,area,glide])
}

// The layer rows are exposed to the anatomical view. Reuse them across
// steps and read edited radii, weights and travel before each solve.
export function calfFibres(section,length,points,area,layout,sections){
  const sites=new Float64Array(points.length*3)
  for(let i=0;i<points.length;i++){
    const p=points[i]
    sites[3*i]=p.t;sites[3*i+1]=p.a;sites[3*i+2]=p.b
  }
  const contours=contourInput(layout)
  const data=collect(engine.humanoit_bind_fibres,Float64Array,3*stride+15*points.length,
    values(sections??sampleSections(section,contours)),+!sections,contours,values(sites))
  const bank=data.subarray(0,3*stride),links=data.subarray(3*stride)
  const layers=Array.from({length:3},(_,j)=>{
    const rows=Array.from({length:count},(_,i)=>{
      const k=j*stride+1+i*columns
      const [t,x,z,w,d,radius,weight,tendon]=bank.subarray(k,k+columns)
      return {t,x,z,w,d,radius,weight,tendon,shift:0,scale:1,lift:0}
    })
    return {rows,deep:j===2,update(drive,glide=0){solve(drive,glide,j)}}
  })
  const field=new Float64Array(points.length*28)
  const result=new Float64Array(outputs+points.length*2)
  function solve(drive,glide,mode){
    for(let j=0;j<3;j++){
      if(mode<3&&mode!==j)continue
      let k=j*stride+1
      for(const r of layers[j].rows){
        bank[k]=r.t;bank[k+5]=r.radius;bank[k+6]=r.weight;bank[k+7]=r.tendon
        k+=columns
      }
    }
    if(mode===4){
      let k=0
      for(const p of points){
        const m=p.activeModes
        field[k++]=p.size;field[k++]=p.margin;field[k++]=p.belly;field[k++]=p.a
        field[k++]=p.b;field[k++]=p.fade;field[k++]=p.flux;field[k++]=p.balance
        field[k++]=m.innerRim;field[k++]=m.outerRim;field[k++]=m.lip;field[k++]=m.shift
        field[k++]=m.outerMix;field[k++]=m.channel;field[k++]=m.tibial;field[k++]=m.strap
        field[k++]=m.fibular;field[k++]=m.longus;field[k++]=m.brevis;field[k++]=m.rock
        field[k++]=m.ankle;field[k++]=m.inner;field[k++]=m.outer;field[k++]=m.deep
        field[k++]=m.cord;field[k++]=m.front;field[k++]=m.side;field[k++]=m.planes
      }
    }
    const out=mode===4?result:result.subarray(0,outputs)
    invoke(engine.humanoit_fitted_fibres,values(bank),values(mode===4?links:[]),values(mode===4?field:[]),
      controls(drive,length,area,glide),mode,output(Float64Array,out))
    for(let j=0;j<3;j++){
      if(mode<3&&mode!==j)continue
      let k=3*j*count
      for(const row of layers[j].rows){
        row.shift=out[k++];row.scale=out[k++];row.lift=out[k++]
      }
    }
    if(mode===4){
      let k=outputs
      for(const p of points){p.mark=out[k++];p.lift=out[k++]}
    }
  }
  function update(drive,glide=0){
    solve(drive,glide,3)
    return layers
  }
  function push(drive,glide=0){solve(drive,glide,4)}
  return {update,push}
}
