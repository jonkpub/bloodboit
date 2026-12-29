import {engine} from '../blood.js'

// Arguments are XYZ offsets into the shared buffer. Copy only the two faces.
export function overlap(p,a,b,c,i,j,k,best){
  return engine.humanoit_overlap(
    p[a],p[a+1],p[a+2],p[b],p[b+1],p[b+2],p[c],p[c+1],p[c+2],
    p[i],p[i+1],p[i+2],p[j],p[j+1],p[j+2],p[k],p[k+1],p[k+2],best)
}
