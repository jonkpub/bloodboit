import {engine,input,inOut,invoke} from '../blood.js'

// Fit a tangent plane by weighting nearby vertices in the undeformed mesh.
// Keep the tangent coordinates fixed while relaxing changes in curvature.
export function fairTorso(data, p, bust, hip, cap, backBlend = 0) {
  if (!bust && !hip && !cap && !backBlend) return
  const {anchor, triangles} = data
  if (!anchor || !triangles || !p) throw RangeError('Invalid mesh dimensions or indices.')
  invoke(
    engine.humanoit_survey_fair_torso,
    input(Float32Array, anchor),
    input(Uint32Array, triangles),
    inOut(Float32Array, p),
    bust,
    hip,
    cap,
    backBlend
  )
}
