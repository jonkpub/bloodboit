import {engine,input,output,inOut,invoke} from '../blood.js'

// In neutral model space, a given distance along the chest is not the same
// as the distance out from the midline. Weight by both depth and breadth
// to redistribute the anterior surface without widening the rib cage.
const weightKeys = ['scapula', 'drop', 'foldLift', 'line', 'blade', 'collar', 'fold', 'arc',
  'lower', 'sternum', 'sidewall', 'underside', 'ribs', 'cup', 'cupBreadth', 'side', 'high',
  'pelvis', 'round', 'thigh', 'flank', 'lumbar']
const surfaceKeys = ['shoulderSlope', 'shoulderLine', 'scapula', 'backArc', 'underarm',
  'shoulderBlend', 'bustLift', 'bustSpan', 'bustDepth', 'bustFill', 'bustSize', 'chestSlope',
  'bustCurve', 'bustRound', 'chestBlend', 'belly', 'seatLift', 'seatDepth', 'hipRound',
  'hipBlend', 'seatBlend', 'softness']

export function contourWeights(x, y, z) {
  const out = new Float64Array(22)
  invoke(engine.humanoit_survey_contour_weights, x, y, z, output(Float64Array, out))
  const result = {}
  for (let i = 0; i < weightKeys.length; i++) result[weightKeys[i]] = out[i]
  return result
}

export function shapeContours(pt, p, values) {
  const w = pt.contours
  const weights = new Float64Array(22),
    settings = new Float64Array(22)
  for (let i = 0; i < weightKeys.length; i++) weights[i] = w[weightKeys[i]]
  for (let i = 0; i < surfaceKeys.length; i++) settings[i] = values[surfaceKeys[i]]
  invoke(
    engine.humanoit_survey_shape_contours,
    inOut(Float32Array, p),
    pt.i,
    pt.backOnly ? 1 : 0,
    input(Float64Array, weights),
    input(Float64Array, settings)
  )
}
