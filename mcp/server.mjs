// Preserve one stdio entry point for pairing, saved configurations and
// packaged clients. Portable installers also work on systems without a
// compatible Blood compiler. A present but broken native build is an error.
import {lstat} from 'node:fs/promises'
import {mcpExecutable} from './executable.mjs'

const choice=process.env.HUMANOIT_MCP_ENGINE??'auto'
if(!['auto','native','sdk'].includes(choice))
  throw Error('HUMANOIT_MCP_ENGINE must be auto, native or sdk.')

async function available(){
  try{
    const info=await lstat(mcpExecutable)
    if(!info.isFile())throw Error('Expected a regular Humanoit MCP executable.')
    return true
  }catch(error){
    if(error.code==='ENOENT'&&choice==='auto')return false
    throw error
  }
}

if(choice!=='sdk'&&await available())await import('./native.mjs')
else await import('./sdk.mjs')
