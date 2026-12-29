import {engine,input,output,invoke} from '../blood.js'

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (v, s) => [v[0] * s, v[1] * s, v[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const length = (v) => Math.sqrt(dot(v, v))
export const unit = (v) => mul(v, 1 / Math.max(1e-10, length(v)))
export const dist = (a, b) => length(sub(a, b))
export const mid = (a, b) => mul(add(a, b), 0.5)
export const point = (p, id) => [p[3 * id] * 1000, p[3 * id + 1] * 1000, p[3 * id + 2] * 1000]
const X = [1, 0, 0],
  Y = [0, 1, 0],
  zero = [0, 0, 0]
const registry = new WeakMap()
const encoder = new TextEncoder()
const sectionNames = ['torso', 'leg', 'foot', 'arm', 'hand', 'head']

function stringTable(names) {
  const encoded = new Array(names.length)
  let bytes = 0
  for (let i = 0; i < names.length; i++) {
    const value = encoder.encode(names[i])
    encoded[i] = value
    bytes += value.length
  }
  const data = new Uint8Array(bytes),
    offsets = new Uint32Array(names.length + 1)
  let at = 0
  for (let i = 0; i < names.length; i++) {
    offsets[i] = at
    data.set(encoded[i], at)
    at += encoded[i].length
  }
  offsets[names.length] = at
  return {data, offsets}
}

export function sections(b) {
  if (registry.has(b)) return registry.get(b)
  const {anchor, triangles, jointIds, offsets, jointNames} = b
  if (!Array.isArray(jointNames) || !anchor || !triangles || !jointIds || !offsets)
    throw RangeError('Invalid mesh dimensions or indices.')
  const names = stringTable(jointNames)
  const counts = new Uint32Array(12),
    empty = new Uint32Array(0)
  const fields = () => [
    input(Float32Array, anchor),
    input(Uint32Array, triangles),
    input(Uint32Array, jointIds),
    input(Uint32Array, offsets),
    input(Uint8Array, names.data),
    input(Uint32Array, names.offsets),
    output(Uint32Array, counts),
  ]
  invoke(engine.humanoit_survey_sections, ...fields(), output(Uint32Array, empty), output(Uint32Array, empty))
  let totalV = 0,
    totalE = 0
  for (let g = 0; g < 6; g++) {
    totalV += counts[2 * g]
    totalE += counts[2 * g + 1]
  }
  const vertices = new Uint32Array(totalV),
    edges = new Uint32Array(totalE)
  if (totalV || totalE)
    invoke(engine.humanoit_survey_sections, ...fields(), output(Uint32Array, vertices), output(Uint32Array, edges))
  const result = {}
  let vp = 0,
    ep = 0
  for (let g = 0; g < 6; g++) {
    const vn = counts[2 * g],
      en = counts[2 * g + 1]
    result[sectionNames[g]] = {vertices: vertices.slice(vp, vp + vn), edges: edges.slice(ep, ep + en)}
    vp += vn
    ep += en
  }
  registry.set(b, result)
  return result
}

export function frame(group, p, origin = zero, n = Y, across = X) {
  const vertices = group.vertices,
    edges = group.edges
  const count = vertices.length
  const u = new Float64Array(count),
    v = new Float64Array(count),
    s = new Float64Array(count),
    axes = new Float64Array(9)
  invoke(
    engine.humanoit_survey_frame,
    input(Uint32Array, vertices),
    input(Uint32Array, edges),
    input(Float32Array, p),
    input(Float64Array, origin),
    input(Float64Array, n),
    input(Float64Array, across),
    output(Float64Array, u),
    output(Float64Array, v),
    output(Float64Array, s),
    output(Float64Array, axes)
  )
  const x = [axes[0], axes[1], axes[2]],
    y = [axes[3], axes[4], axes[5]],
    normal = [axes[6], axes[7], axes[8]]
  function sweep(levels) {
    const order = [...levels].sort((a, b) => a - b)
    const list = new Float64Array(order.length)
    for (let i = 0; i < order.length; i++) list[i] = order[i]
    const req = new Uint32Array(2),
      meta = new Float64Array(order.length * 8),
      counts = new Uint32Array(order.length),
      hull = new Float64Array(0)
    const call = target =>
      invoke(
        engine.humanoit_survey_frame_sweep,
        input(Float64Array, u),
        input(Float64Array, v),
        input(Float64Array, s),
        input(Uint32Array, edges),
        input(Float64Array, list),
        output(Uint32Array, req),
        output(Float64Array, meta),
        output(Uint32Array, counts),
        output(Float64Array, target)
      )
    call(hull)
    let points = hull
    if (req[1] > 0) {
      points = new Float64Array(req[1] * 2)
      call(points)
    }
    const profiles = new Array(req[0])
    let offset = 0
    for (let i = 0; i < req[0]; i++) {
      const m = i * 8,
        n = counts[i],
        shape = new Array(n)
      for (let k = 0; k < n; k++)
        shape[k] = [points[2 * (offset + k)], points[2 * (offset + k) + 1]]
      offset += n
      profiles[i] = {
        level: meta[m],
        left: meta[m + 1],
        right: meta[m + 2],
        lo: meta[m + 3],
        hi: meta[m + 4],
        width: meta[m + 5],
        depth: meta[m + 6],
        girth: meta[m + 7],
        hull: shape,
      }
    }
    return profiles
  }
  function cut(level) {
    return sweep([level])[0]
  }
  function run(a, b, N = 24) {
    return sweep(Array.from({length: N + 1}, (_, i) => a + ((b - a) * i) / N))
  }
  return {u, v, s, x, y, normal, sweep, cut, run}
}

export function extremum(rows, field, sign = 1) {
  if (!rows.length) return rows.reduce((a, b) => (sign * b[field] > sign * a[field] ? b : a))
  const values = new Float64Array(rows.length)
  for (let i = 0; i < rows.length; i++) values[i] = rows[i][field]
  const out = new Uint32Array(1)
  invoke(engine.humanoit_survey_extremum_index, input(Float64Array, values), sign, output(Uint32Array, out))
  return rows[out[0]]
}
