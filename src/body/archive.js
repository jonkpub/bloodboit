import {engine,withBytes} from '../blood.js'
import {packFetch} from '../platform/pack-reader.js'
// Humanoit v1. An aligned, compressed set of typed arrays. See scripts/body/pack.py.
const classes = { u8: Uint8Array, i16: Int16Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array }

const messages = [
  'Invalid Humanoit model archive',
  'Truncated model archive',
  'Invalid Humanoit model header',
  'Invalid model header JSON',
  'Invalid model table',
  'Unsupported Humanoit model version',
  'Malformed model table',
  'Malformed model table',
  'Unexpected MHR topology',
  'Invalid gzip model archive',
]

function archiveError(code) {
  return new Error(messages[-code] ?? messages[0])
}

function unpack(buffer) {
  // The model can be much larger than its one MB table. Only lend Blood
  // the header and the backing length. Views preserve aliases and offsets.
  if (buffer.byteLength > 0xffffffff) throw new Error('Invalid model table')
  const prefix = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1000008))
  const headerSize = withBytes(prefix, (ptr, len) =>
    engine.humanoit_body_archive_table(ptr, len, buffer.byteLength))
  if (headerSize < 0) throw archiveError(headerSize)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headerSize)))
  const object = Object.assign(Object.create(null), {
    source: json.source,
    jointNames: json.jointNames,
    parameterNames: json.parameterNames,
  })
  for (const [name, [kind, offset, count]] of Object.entries(json.arrays)) {
    object[name] = new classes[kind](buffer, 8 + headerSize + offset, count)
  }
  return object
}

export async function readArchive({ url, onProgress, signal, bytes } = {}) {
  onProgress?.(0)
  let source
  if (bytes) {
    source = new Response(bytes).body
  } else {
    const response = url ? await fetch(url, { signal }) : await packFetch(new URL('body/momentum.fmr', document.baseURI), { signal })
    if (!url && response.status===404) throw Error('This project requires the Momentum Human Rig package. See Settings → Packages.')
    if (!response.ok) throw new Error('Model unavailable (HTTP ' + response.status + ')')
    const total = Number(response.headers.get('Content-Length')) || 42592437
    let seen = 0,
      prior = -1
    source = response.body.pipeThrough(
      new TransformStream({
        transform(chunk, ctrl) {
          seen += chunk.length
          const part = Math.min(90, Math.floor((90 * seen) / total))
          if (part !== prior) {
            onProgress?.(part / 100)
            prior = part
          }
          ctrl.enqueue(chunk)
        },
      })
    )
  }
  // Native decompression also validates the gzip checksum.
  const data = await new Response(source.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  onProgress?.(0.93)
  return unpack(data)
}
