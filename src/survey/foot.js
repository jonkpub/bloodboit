import {engine,input,output,invoke} from '../blood.js'

export function measureFoot(group, m, J) {
  const p = m.positions
  const second = J('indextoe_02_l'),
    ankle = J('foot_l'),
    big = J('bigtoe_01_l'),
    little = J('littletoe_01_l')
  const joints = new Float64Array([
    second[0], second[1], second[2],
    ankle[0], ankle[1], ankle[2],
    big[0], big[1], big[2],
    little[0], little[1], little[2],
  ])
  const out = new Float64Array(10)
  invoke(
    engine.humanoit_survey_measure_foot,
    input(Uint32Array, group.vertices),
    input(Uint32Array, group.edges),
    input(Float32Array, p),
    input(Float64Array, joints),
    output(Float64Array, out)
  )
  return {
    77: out[5],
    84: out[6],
    86: out[7],
    74: out[2],
    68: out[1],
    75: out[3],
    76: out[4],
    67: out[0],
    96: out[8],
    97: out[9],
  }
}
