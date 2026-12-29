import test from 'node:test'
import assert from 'node:assert/strict'
import {request} from '../../src/blood.js'

test('development profile gates are enforced before private models or plugins load',async()=>{
  const {default:config}=await import('../../vite.config.js')
  await assert.rejects(config({mode:'petite',command:'build'}),/local development server/)
  const web=await config({mode:'web',command:'build'})
  assert.equal(web.define.__HUMANOIT_DEV_MCP__,'null')
  assert.equal(web.define['import.meta.env.HUMANOIT_PROFILE_ONLY'],true)
  assert.equal(web.base,'/')
  assert.equal(web.build.outDir,'output/web')
  assert.equal(web.build.rollupOptions.input.pack,'src/platform/web/worker.js')
  assert.equal(web.server.host,'127.0.0.1')
  assert.equal(web.server.strictPort,true)
  assert.equal(web.preview.port,5848)
  assert.match(web.cacheDir,/^node_modules\/\.vite-humanoit-\d{1,5}$/)
  const local=await config({mode:'development',command:'serve'})
  assert.equal(local.define['import.meta.env.HUMANOIT_WEB_LIBRARY'],false)
  assert.equal(local.define['import.meta.env.HUMANOIT_NATIVE_TILES'],false)
  assert.equal(local.base,'./')
  assert.equal(local.build.outDir,'dist')
  const bridge=JSON.parse(local.define.__HUMANOIT_DEV_MCP__)
  assert.equal(bridge.command,process.execPath)
  assert.match(bridge.args[0],/mcp[/\\]server\.mjs$/)
  assert.equal(local.server.hmr,false)
  assert.equal(local.build.rollupOptions.input.face,'face.html')
  assert.equal((await config({mode:'development',command:'build'})).define.__HUMANOIT_DEV_MCP__,'null')
})

test('each local server gets a numeric optimizer cache with the same CLI precedence',()=>{
  const cache=(...args)=>request('workspace.build',{arguments:args}).cache
  for(const args of [[],['--port',''],['--port=5','--port'],['--port','./cache'],['--port=123456']])
    assert.equal(cache(...args),'node_modules/.vite-humanoit-5848')
  assert.equal(cache('--port=4242','--port','06789'),'node_modules/.vite-humanoit-06789')
  const isolated=request('workspace.build',{mode:'character',command:'serve',profileOnly:true})
  assert.deepEqual(isolated.plugins,['character'])
  assert(!isolated.preview)
})
