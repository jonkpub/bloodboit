import {engine,input,inOut,invoke,output} from '../blood.js'

// Offsets address the mesh's XYZ buffer. Commit the entire corrected
// surface only after Blood has checked every triangle and probe value.
export function seatProbe(positions,triangles,center,radius){
  const data=new Float64Array(2)
  invoke(engine.humanoit_fitted_probe,input(Uint32Array,triangles),input(Float64Array,[...center,radius]),
    +(positions instanceof Float32Array),inOut(Float64Array,positions),output(Float64Array,data))
  return {max:data[0],remaining:data[1]<0?undefined:data[1]}
}
