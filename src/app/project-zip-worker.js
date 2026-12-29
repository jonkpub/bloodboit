import {packProject} from '../platform/project-archive.js'

self.onmessage=({data})=>{
  const bytes=packProject(data)
  self.postMessage(bytes,[bytes.buffer])
}
