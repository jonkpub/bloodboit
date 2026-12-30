import {fitCage} from './calf-fit.js'

// Workers transfer only the displacement modes and their free-node map.
// Full playback also consumes the mass, stiffness and load operators.
export function projectCalf(cage,surfaceOnly=false){
  return fitCage(cage,surfaceOnly?2:1)
}
