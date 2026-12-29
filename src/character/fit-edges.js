import {character} from './engine.js'

const pins=points=>(points??[]).map(({index,anchor})=>({index,anchor}))
export function fitEdges({vertexCount,contours,keypoints,surface,scanSupports}){
  const values=character('edges',{
    vertex_count:vertexCount,
    contours:(contours??[]).map(({anchors})=>({anchors:anchors??[]})),
    keypoints:(keypoints??[]).map(({anchor})=>({anchor})),
    surface:(surface??[]).map(([anchor])=>({anchor:Array.isArray(anchor)?anchor:null})),
    scan_supports:scanSupports?{
      custom_keypoints:pins(scanSupports.customKeypoints),custom_face_landmarks:pins(scanSupports.customFaceLandmarks),
      custom_face_curves:(scanSupports.customFaceCurves??[]).map(({indices,loop})=>({indices:Array.from(indices),is_loop:!!loop})),
    }:null,
  })
  return new Set(values)
}
