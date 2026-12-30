import {Quaternion,Vector3} from 'three'

// Mirrored tapered tubes. No character, foot pack or pose assets.
export function calfFixture(rows=54){
  const jointNames=[],joints=[],rotations=[],p=[],triangles=[]
  const count=24
  for(const sign of [1,-1]){
    for(const [name,y,z] of [['thigh',.87,0],['calf',.48,0],['foot',.08,0],['ball',.04,.14]]){
      jointNames.push(name+(sign>0?'_l':'_r'))
      joints.push(.09*sign,y,z);rotations.push(0,0,0,1)
    }
    for(let k=0;k<=rows;k++){
      const row=p.length/3
      const r=.035+.02*Math.exp(-(((k-35)/13)**2))
      for(let i=0;i<count;i++){
        const t=i*2*Math.PI/count
        p.push(sign*(.09+r*Math.cos(t)),k*.01,1.18*r*Math.sin(t))
        if(!k)continue
        const a=row+i,b=row+(i+1)%count
        const pair=[a-count,a,b-count,b-count,a,b]
        triangles.push(...(sign>0?pair:pair.reverse()))
      }
    }
  }
  const rest={positions:Float32Array.from(p),joints:Float32Array.from(joints),rotations:Float32Array.from(rotations)}
  const body={jointNames,anchor:rest.positions.slice(),triangles:Uint32Array.from(triangles)}
  const frame=structuredClone(rest)
  for(const i of [3,7]){
    frame.joints[3*i+1]=-.015
    frame.joints[3*i+2]=.105
    new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.46).toArray(frame.rotations,4*(i-1))
  }
  return {body,rest,frame}
}
