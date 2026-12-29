// Shared by fitting and contact. Paths run from the centre to the left
// corner, where the two sides of the oral opening meet.
import {engine,invoke,output} from '../blood.js'
const values=new Uint32Array(26)
invoke(engine.humanoit_lips_seam,output(Uint32Array,values))
export const lipSeam=[
  Array.from(values.subarray(0,13)),
  Array.from(values.subarray(13,26))
]
