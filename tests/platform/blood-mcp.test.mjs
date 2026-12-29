// A synthetic editor exercises the actual stdio server, loopback transport
// and a private, temporary configuration directory across process restarts.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,readdirSync,readFileSync,realpathSync,rmSync,statSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {WebSocket} from 'ws'
import {mcpPorts} from '../../companion/ports.mjs'
import {toolCatalog} from '../../src/automation/tool-catalog.js'

const hostScript=fileURLToPath(new URL('../../mcp/server.mjs',import.meta.url))
const repoRoot=fileURLToPath(new URL('../../',import.meta.url))

const endpoint='/humanoit/v1'
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))

async function waitFor(predicate,label,timeout=35000){
  const start=Date.now()
  for(;;){
    const value=await predicate()
    if(value)return value
    if(Date.now()-start>timeout)throw Error('Timed out waiting for '+label)
    await sleep(25)
  }
}

async function sign(code,nonce,role){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const data=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(endpoint+'/'+role+'/'+nonce))
  return Array.from(new Uint8Array(data),n=>n.toString(16).padStart(2,'0')).join('')
}

async function portFree(port){
  return await new Promise(resolve=>{
    const server=createServer()
    server.once('error',()=>resolve(false))
    server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true)))
  })
}

class Client{
  constructor(child){
    this.child=child
    this.buffer=''
    this.nextId=1
    this.pending=new Map()
    this.messages=[]
    this.notifications=[]
    this.rawLines=[]
    this.stderr=''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{
      this.buffer+=chunk
      for(;;){
        const at=this.buffer.indexOf('\n')
        if(at<0)break
        const line=this.buffer.slice(0,at)
        this.buffer=this.buffer.slice(at+1)
        if(!line)continue
        this.rawLines.push(line)
        const message=JSON.parse(line)
        assert.equal(message.jsonrpc,'2.0')
        this.messages.push(message)
        if(message.id!==undefined&&message.id!==null&&this.pending.has(message.id)){
          const pending=this.pending.get(message.id)
          this.pending.delete(message.id)
          clearTimeout(pending.timer)
          pending.resolve(message)
        }else if(message.id===undefined||message.id===null){
          this.notifications.push(message)
        }
      }
    })
    child.stderr.on('data',chunk=>{this.stderr+=chunk})
  }
  raw(line){this.child.stdin.write(line+'\n')}
  send(message){this.child.stdin.write(JSON.stringify(message)+'\n')}
  request(method,params={}){
    const id=this.nextId++
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        if(this.pending.delete(id))reject(Error('MCP request timed out: '+method+' '+this.stderr))
      },30000)
      this.pending.set(id,{resolve,reject,timer})
      this.lastRequestId=id
      this.send({jsonrpc:'2.0',id,method,params})
    })
  }
  async callTool(name,args={},extra={}){
    const params={name,arguments:args,...extra}
    const response=await this.request('tools/call',params)
    return response
  }
  notify(method,params={}){this.send({jsonrpc:'2.0',method,params})}
}

function resultOf(response){return response.result}
function textOf(toolResponse){
  const content=toolResponse.result?.content??[]
  return content[0]?.text??''
}
function isError(toolResponse){return toolResponse.result?.isError===true}

function spawnHost(origin,profile,env){
  return spawn(process.execPath,[hostScript,origin,profile],{cwd:repoRoot,env:{...env,HUMANOIT_MCP_ENGINE:'native'},stdio:['pipe','pipe','pipe']})
}

async function bounded(promise,ms=5000){
  let timer
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})
  try{return await Promise.race([promise,timeout])}finally{clearTimeout(timer)}
}
async function exitOf(child){
  return await new Promise(resolve=>{
    if(child.exitCode!==null)return resolve({code:child.exitCode,signal:child.signalCode})
    child.once('exit',(code,signal)=>resolve({code,signal}))
  })
}

test('native Blood MCP stdio transport works end to end with synthetic loopback editor',{timeout:120000},async t=>{
  const temp=realpathSync(mkdtempSync(join(tmpdir(),'humanoit-blood-mcp-')))
  t.after(()=>{try{rmSync(temp,{recursive:true,force:true})}catch{}})
  const home=join(temp,'home')
  const config=join(temp,'config')
  const local=join(temp,'local')
  const env={...process.env,HOME:home,XDG_CONFIG_HOME:config,LOCALAPPDATA:local}
  delete env.HUMANOIT_MCP_DEBUG

  const origin='http://127.0.0.1:5999'
  const profile='--profile='+randomUUID()
  const child=spawnHost(origin,profile,env)
  let editor=null
  let editorMessages=[]
  t.after(()=>{
    try{editor?.terminate()}catch{}
    try{child.kill()}catch{}
  })
  const client=new Client(child)

  const init=await client.request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic-client',version:'1'}})
  assert.equal(init.result.protocolVersion,'2025-06-18')
  assert.equal(init.result.serverInfo.name,'humanoit')
  assert.equal(init.result.serverInfo.version,JSON.parse(readFileSync(join(repoRoot,'package.json'),'utf8')).version)
  assert.ok(init.result.instructions.includes('Humanoit')||init.result.instructions.length>100)
  client.notify('notifications/initialized',{})

  const tools=await client.request('tools/list',{})
  const listed=tools.result.tools
  assert.equal(listed.length,toolCatalog().length+1)
  assert.equal(listed[0].name,'humanoit_pair')
  assert.deepEqual(listed.slice(1).map(tool=>tool.name),toolCatalog().map(tool=>tool.name))
  assert.deepEqual(listed.slice(1),toolCatalog())

  const resources=await client.request('resources/list',{})
  assert.equal(resources.result.resources.length,17)
  const guide=await client.request('resources/read',{uri:'humanoit://guide'})
  assert.equal(guide.result.contents[0].text,readFileSync(join(repoRoot,'mcp','SKILL.md'),'utf8'))
  const missing=await client.request('resources/read',{uri:'humanoit://missing'})
  assert.equal(missing.error.code,-32603)
  assert.equal(missing.error.message,'Unknown Humanoit guide.')
  const prompts=await client.request('prompts/list',{})
  assert.deepEqual(prompts.result.prompts.map(prompt=>prompt.name),['beard','hair','humanoit'])
  const hair=await client.request('prompts/get',{name:'hair'})
  assert.match(hair.result.messages[0].content.text,/Read humanoit:\/\/hair/)
  const beard=await client.request('prompts/get',{name:'beard'})
  assert.equal(beard.result.messages[0].content.text,readFileSync(join(repoRoot,'skills','humanoit-hair','references','beard.md'),'utf8'))

  // External MCP input is always wrapped as rpc; it cannot inject internal transport events.
  const before=client.messages.length
  client.raw('{"event":"init","origin":"https://evil.example"}')
  await waitFor(()=>client.messages.length>before&&client.messages.some(m=>m.id===null&&m.error),'wrapped invalid request response')
  assert.equal(client.messages.find(m=>m.id===null&&m.error).error.code,-32600)
  const stillTools=await client.request('tools/list',{})
  assert.equal(stillTools.result.tools.length,toolCatalog().length+1)

  const beforePair=await client.callTool('humanoit_inspect',{})
  assert.equal(isError(beforePair),true)
  assert.match(textOf(beforePair),/^(No saved MCP pairing|Enable MCP in Humanoit and call humanoit_pair first\.)/)
  const badPair=await client.callTool('humanoit_pair',{code:'not-a-uuid'})
  assert.equal(isError(badPair),true)
  assert.equal(textOf(badPair),'Invalid pair request.')
  const invalidPanel=await client.callTool('humanoit_open_panel',{panel:'Settings'})
  assert.equal(isError(invalidPanel),true)
  assert.match(textOf(invalidPanel),/^No saved MCP pairing/)
  const unknownTool=await client.callTool('humanoit_nope',{})
  assert.equal(isError(unknownTool),true)
  assert.match(textOf(unknownTool),/^No saved MCP pairing/)

  const ports=[...mcpPorts].reverse()
  let port=null
  for(const candidate of ports)if(await portFree(candidate)){port=candidate;break}
  assert.ok(port,'no synthetic loopback test port available')

  const pairCode=randomUUID()
  const pairPromise=client.callTool('humanoit_pair',{code:pairCode,port})
  const url='ws://127.0.0.1:'+port+endpoint

  // Wait for the listener with an explicit wrong-origin check; it must be rejected.
  let rejected=null
  await waitFor(async()=>{
    if(rejected)return true
    return await new Promise(resolve=>{
      const socket=new WebSocket(url,{origin:'https://evil.example'})
      socket.once('unexpected-response',(request,response)=>{
        rejected=response.statusCode
        response.resume()
        try{socket.terminate()}catch{}
        resolve(true)
      })
      socket.once('open',()=>{try{socket.terminate()}catch{};resolve(false)})
      socket.once('error',()=>{resolve(false)})
    })
  },'trusted-origin rejection')
  assert.equal(rejected,401)
  // A wrong path with the trusted origin is also rejected before pairing state changes.
  const wrongPathStatus=await new Promise(resolve=>{
    const socket=new WebSocket('ws://127.0.0.1:'+port+'/wrong',{origin})
    socket.once('unexpected-response',(request,response)=>{response.resume();try{socket.terminate()}catch{};resolve(response.statusCode)})
    socket.once('open',()=>{try{socket.terminate()}catch{};resolve(200)})
    socket.once('error',()=>resolve(-1))
  })
  assert.equal(wrongPathStatus,401)

  editor=new WebSocket(url,{origin})
  const editorOpened=new Promise((resolve,reject)=>{editor.once('open',resolve);editor.once('error',reject)})
  editor.on('message',data=>editorMessages.push(JSON.parse(data.toString())))
  await editorOpened
  const nonce=randomUUID()
  editor.send(JSON.stringify({nonce}))
  const challenge=await waitFor(()=>editorMessages.find(message=>typeof message.signature==='string'),'bridge challenge')
  assert.equal(challenge.signature,await sign(pairCode,nonce,'bridge'))
  editor.send(JSON.stringify({signature:await sign(pairCode,nonce,'editor')}))
  const catalogRequest=await waitFor(()=>editorMessages.find(message=>message.name==='humanoit_editor_catalog'),'catalog request')
  assert.equal(catalogRequest.api,2)
  assert.deepEqual(catalogRequest.args,{})
  const liveCatalog={version:1,tools:toolCatalog(),guides:{wizard:'Synthetic live wizard'},hairBrief:'Synthetic live hair'}
  editor.send(JSON.stringify({id:catalogRequest.id,result:liveCatalog}))

  const paired=await pairPromise
  assert.equal(isError(paired),false)
  assert.equal(paired.result.structuredContent.connected,true)
  assert.ok(client.notifications.some(message=>message.method==='notifications/tools/list_changed'))
  assert.ok(client.notifications.some(message=>message.method==='notifications/resources/list_changed'))

  // Synthetic pairing state is written only inside the test temp directory.
  const files=[]
  const scan=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const full=join(dir,entry.name);if(entry.isDirectory())scan(full);else if(entry.name.endsWith('.json'))files.push(full)}}
  scan(temp)
  assert.equal(files.length,1)
  const recordPath=files[0]
  assert.ok(recordPath.startsWith(temp))
  const record=JSON.parse(readFileSync(recordPath,'utf8'))
  assert.equal(record.port,port)
  assert.match(record.key,/^[0-9a-f]{64}$/)
  if(process.platform!=='win32')assert.equal(statSync(recordPath).mode&0o077,0)
  assert.match(recordPath,/humanoit/i)
  const liveGuide=await client.request('resources/read',{uri:'humanoit://wizard'})
  assert.equal(liveGuide.result.contents[0].text,'Synthetic live wizard')
  const liveHair=await client.request('prompts/get',{name:'hair'})
  assert.equal(liveHair.result.messages[0].content.text,'Synthetic live hair')

  const nextEditor=async()=>{
    const start=editorMessages.length
    return await waitFor(()=>editorMessages.length>start?editorMessages[start]:null,'editor command')
  }

  const stateResult={access:'inspect',panel:'Body',engine:'epic',busy:false,hairColor:null,garments:[]}
  const inspectPromise=client.callTool('humanoit_inspect',{})
  const inspectPacket=await nextEditor()
  assert.equal(inspectPacket.name,'humanoit_inspect')
  assert.deepEqual(inspectPacket.args,{})
  assert.equal(inspectPacket.api,2)
  editor.send(JSON.stringify({id:inspectPacket.id,result:stateResult}))
  const inspected=await inspectPromise
  assert.deepEqual(inspected.result.structuredContent,stateResult)
  assert.equal(textOf(inspected),JSON.stringify(stateResult))

  const capturePromise=client.callTool('humanoit_capture',{focus:'eyes'})
  const capturePacket=await nextEditor()
  assert.deepEqual(capturePacket.args,{angle:'front',focus:'eyes',side:'both',width:1024,height:1024})
  editor.send(JSON.stringify({id:capturePacket.id,result:{...capturePacket.args,image:{mimeType:'image/png',data:'AAAA'}}}))
  const captured=await capturePromise
  assert.equal(captured.result.content.length,2)
  assert.equal(captured.result.content[1].type,'image')
  assert.equal(captured.result.content[1].mimeType,'image/png')
  assert.equal(captured.result.structuredContent.image,undefined)

  const badPanelAfter=await client.callTool('humanoit_open_panel',{panel:'Settings'})
  assert.equal(isError(badPanelAfter),true)
  assert.equal(textOf(badPanelAfter),'Invalid editor arguments.')
  const unknownAfter=await client.callTool('humanoit_nope',{})
  assert.equal(isError(unknownAfter),true)
  assert.equal(textOf(unknownAfter),'Unknown editor command.')

  // Zod input and output validation on the host for a tool not modeled in Blood.
  const editorCount=editorMessages.length
  const badControls=await client.callTool('humanoit_list_controls',{limit:0})
  assert.equal(isError(badControls),true)
  assert.ok(textOf(badControls).length>0)
  assert.equal(editorMessages.length,editorCount)

  const controlsPromise=client.callTool('humanoit_list_controls',{})
  const controlsPacket=await nextEditor()
  assert.equal(controlsPacket.name,'humanoit_list_controls')
  assert.deepEqual(controlsPacket.args,{offset:0,limit:50})
  editor.send(JSON.stringify({id:controlsPacket.id,result:{total:0,offset:0,controls:[]}}))
  const controls=await controlsPromise
  assert.equal(isError(controls),false)
  assert.deepEqual(controls.result.structuredContent,{total:0,offset:0,controls:[]})

  const badOutputPromise=client.callTool('humanoit_get_preview',{})
  const previewPacket=await nextEditor()
  assert.equal(previewPacket.name,'humanoit_get_preview')
  editor.send(JSON.stringify({id:previewPacket.id,result:{mode:'bogus'}}))
  const badOutput=await badOutputPromise
  assert.equal(isError(badOutput),true)
  assert.equal(textOf(badOutput),'Invalid editor result for this tool. Check editor and server versions. Inspect and poll before continuing. Do not replay the command.')

  // Progress and cancellation on a sent read: the cancelled reply is drained.
  const progressPromise=client.callTool('humanoit_inspect',{}, {_meta:{progressToken:'synthetic-token'}})
  const progressPacket=await nextEditor()
  editor.send(JSON.stringify({id:progressPacket.id,progress:'Synthetic progress'}))
  const progress=await waitFor(()=>client.notifications.find(message=>message.method==='notifications/progress'),'progress notification')
  assert.equal(progress.params.progressToken,'synthetic-token')
  assert.equal(progress.params.progress,1)
  assert.equal(progress.params.message,'Synthetic progress')

  editor.send(JSON.stringify({id:progressPacket.id,result:stateResult}))
  const progressed=await progressPromise
  assert.deepEqual(progressed.result.structuredContent,stateResult)

  const cancelPromise=client.callTool('humananoit_inspect'.replace('humananoit','humanoit'),{})
  const cancelId=client.lastRequestId
  const cancelPacket=await nextEditor()
  client.notify('notifications/cancelled',{requestId:cancelId,reason:'synthetic cancel'})
  const cancelled=await cancelPromise
  assert.equal(isError(cancelled),true)
  assert.equal(textOf(cancelled),'Command cancelled. Inspect the editor before retrying.')
  const countAfterCancel=client.messages.length
  editor.send(JSON.stringify({id:cancelPacket.id,result:stateResult}))
  await sleep(150)
  assert.equal(client.messages.length,countAfterCancel)
  const afterDrain=client.callTool('humanoit_inspect',{})
  const afterDrainPacket=await nextEditor()
  editor.send(JSON.stringify({id:afterDrainPacket.id,result:stateResult}))
  const drained=await afterDrain
  assert.equal(isError(drained),false)
  assert.deepEqual(drained.result.structuredContent,stateResult)

  const key=record.key
  for(const line of client.rawLines){
    assert.equal(line.includes(key),false)
    assert.equal(line.includes('"kind":"effect"'),false)
    assert.equal(line.includes('"event":"socket_'),false)
  }

  // Closing stdin closes the editor link and exits cleanly.
  const editorClosed=new Promise(resolve=>editor.once('close',(code)=>resolve(code)))
  client.child.stdin.end()
  const closedCode=await bounded(editorClosed)
  assert.ok(closedCode!==null,'editor socket closes after stdin ends')
  const exit=await bounded(exitOf(child))
  assert.ok(exit,'host exits after stdin ends')
  assert.equal(exit.code,0,client.stderr)
  assert.equal(await portFree(port),true)

  // A second process with the same profile restores the saved synthetic pairing.
  const child2=spawnHost(origin,profile,env)
  t.after(()=>{try{child2.kill()}catch{}})
  const client2=new Client(child2)
  const init2=await client2.request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic-client',version:'1'}})
  assert.equal(init2.result.serverInfo.name,'humanoit')
  client2.notify('notifications/initialized',{})
  const connectRestored=async()=>{
    for(let attempt=0;attempt<80;attempt++){
      try{
        const socket=new WebSocket(url,{origin})
        await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject)})
        return socket
      }catch(error){
        if(!String(error?.message??error).includes('ECONNREFUSED'))throw error
        await sleep(25)
      }
    }
    throw Error('restored listener did not open')
  }
  const restored=await connectRestored()
  t.after(()=>{try{restored.terminate()}catch{}})
  const restoredMessages=[]
  restored.on('message',data=>restoredMessages.push(JSON.parse(data.toString())))
  const nonce2=randomUUID()
  restored.send(JSON.stringify({nonce:nonce2}))
  const challenge2=await waitFor(()=>restoredMessages.find(message=>typeof message.signature==='string'),'restored challenge')
  assert.equal(challenge2.signature,await sign(record.key,nonce2,'bridge'))
  restored.send(JSON.stringify({signature:await sign(record.key,nonce2,'editor')}))
  const catalog2=await waitFor(()=>restoredMessages.find(message=>message.name==='humanoit_editor_catalog'),'restored catalog request')
  restored.send(JSON.stringify({id:catalog2.id,result:liveCatalog}))
  await waitFor(()=>client2.notifications.some(message=>message.method==='notifications/tools/list_changed'),'restored catalog notification')
  const inspect2Promise=client2.callTool('humanoit_inspect',{})
  const inspect2Packet=await waitFor(()=>restoredMessages.find(message=>message.name==='humanoit_inspect'),'restored inspect packet')
  restored.send(JSON.stringify({id:inspect2Packet.id,result:stateResult}))
  const inspect2=await inspect2Promise
  assert.deepEqual(inspect2.result.structuredContent,stateResult)
  const restoredClosed=new Promise(resolve=>restored.once('close',()=>resolve(true)))
  client2.child.stdin.end()
  assert.ok(await bounded(restoredClosed))
  const exit2=await bounded(exitOf(child2))
  assert.ok(exit2)
  assert.equal(exit2.code,0,client2.stderr)
  assert.equal(await portFree(port),true)
})

test('native MCP rejects untrusted editor origins before opening a listener',{timeout:30000},async t=>{
  const home=realpathSync(mkdtempSync(join(tmpdir(),'humanoit-origin-')))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const child=spawnHost('http://editor.example','--profile='+randomUUID(),{
    ...process.env,HOME:home,XDG_CONFIG_HOME:home,LOCALAPPDATA:home,
  })
  t.after(()=>{if(child.exitCode===null)child.kill()})
  let stdout='',stderr=''
  child.stdout.on('data',chunk=>{stdout+=chunk})
  child.stderr.on('data',chunk=>{stderr+=chunk})
  child.stdin.end()
  const status=await new Promise((resolve,reject)=>{
    child.once('error',reject)
    child.once('close',resolve)
  })
  assert.notEqual(status,0)
  assert.equal(stdout,'')
  assert.match(stderr,/origin|HTTPS/i)
  assert.deepEqual(readdirSync(home),[])
})
