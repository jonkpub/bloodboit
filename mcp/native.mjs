// Node owns the WebSocket listener, host timers and Zod adapters. Only the
// initial private event supplies local paths and the bundled tool schemas;
// standard input from the MCP client is always wrapped as an RPC message.
import {spawn} from 'node:child_process'
import {mcpExecutable as binary} from './executable.mjs'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'
import {WebSocketServer} from 'ws'
import {mcpPorts} from '../companion/ports.mjs'
import {commands,state as stateSchema} from '../src/automation/protocol.js'
import {toolCatalog} from '../src/automation/tool-catalog.js'
import {hairBrief} from '../src/automation/hair-guidance.js'

const MAX_OUTPUT=24*1024*1024
const MAX_HOST_LINE=48*1024*1024
const MAX_STDIO_LINE=10*1024*1024
const MAX_VALIDATION_DELAY_MS=5000
const TICK_MS=100
const location=path=>fileURLToPath(new URL(path,import.meta.url))
const repoRoot=location('../')
const [originArg,profileArg=null]=process.argv.slice(2)
if(!originArg)throw Error('Usage: node mcp/server.mjs <editor-origin> [--profile=<uuid>]')

// Environment variables are not a protocol extension. The native process
// only needs the OS paths explicitly named in the initialization event.
const child=spawn(binary,[],{stdio:['pipe','pipe','pipe'],env:{}})
child.stderr.on('data',chunk=>process.stderr.write(chunk))
child.stdin.on('drain',()=>{
  if(stopping||clientEnded)return
  process.stdin.resume()
  for(const {socket} of records.values())socket.resume()
})
child.stdin.on('error',()=>{if(!stopping&&!clientEnded)failClosed('Native MCP transport closed.')})

let activeServer=null
let tickTimer=null
let nextCheckId=1
let nextWsToken=1
let stopping=false
let clientEnded=false
let childExited=false
const records=new Map()
const connRecords=new Map()
let childBuffer=''
let stdinBuffer=Buffer.alloc(0)

function writeChild(message){
  if(stopping||clientEnded||childExited||!child.stdin.writable)return
  const line=JSON.stringify(message)+'\n'
  const bytes=Buffer.byteLength(line)
  if(bytes>MAX_HOST_LINE||child.stdin.writableLength+bytes>2*MAX_HOST_LINE){
    failClosed('Native MCP input exceeded the queue limit.')
    return
  }
  try{
    if(!child.stdin.write(line)){
      process.stdin.pause()
      for(const {socket} of records.values())socket.pause()
    }
  }catch{failClosed('Native MCP transport is unavailable.')}
}

function closeActiveServer(){
  const server=activeServer
  if(!server)return
  activeServer=null
  if(server.humanoitChecks){
    for(const finish of server.humanoitChecks.values())finish(false)
    server.humanoitChecks.clear()
  }
  for(const socket of server.clients??[]){
    try{socket.terminate()}catch{}
  }
  try{server.close()}catch{}
}

function terminateAll(){
  closeActiveServer()
  if(tickTimer){clearInterval(tickTimer);tickTimer=null}
  for(const record of records.values()){
    try{record.socket.terminate()}catch{}
  }
  records.clear()
  connRecords.clear()
  if(!childExited&&!child.stdin.writableEnded)child.stdin.end()
}

function failClosed(message,exitCode=1){
  if(stopping)return
  stopping=true
  process.stderr.write('Humanoit MCP: '+message+'\n')
  terminateAll()
  try{process.stdin.destroy()}catch{}
  process.exitCode=exitCode
}

function socketMessage(record,buffer,isBinary){
  if(stopping||clientEnded)return
  const message={event:'socket_message',conn:record.conn,binary:Boolean(isBinary),len:buffer.length,
    text:isBinary?'':buffer.toString('utf8'),now:Date.now()}
  if(record.conn!==null)return writeChild(message)
  // Until Blood assigns the connection, no editor data has been accepted.
  // Bound both the number of frames and the memory retained while waiting.
  record.size+=buffer.length
  if(record.queue.length>=8||record.size>MAX_OUTPUT){
    record.socket.terminate()
    return
  }
  record.queue.push(message)
}

function openListener(port){
  closeActiveServer()
  const checks=new Map()
  const server=new WebSocketServer({
    host:'127.0.0.1',
    port,
    perMessageDeflate:false,
    maxPayload:MAX_OUTPUT,
    verifyClient(info,done){
      if(stopping||clientEnded||checks.size>=16){done(false);return}
      const request=info.req
      const id=nextCheckId++
      let settled=false
      const finish=accept=>{
        if(settled)return
        settled=true
        clearTimeout(timer)
        server.humanoitChecks?.delete(id)
        done(Boolean(accept))
      }
      const timer=setTimeout(()=>finish(false),MAX_VALIDATION_DELAY_MS)
      timer.unref()
      checks.set(id,finish)
      writeChild({
        event:'socket_check',
        id,
        origin:typeof request.headers.origin==='string'?request.headers.origin:'',
        host:typeof request.headers.host==='string'?request.headers.host:'',
        url:typeof request.url==='string'?request.url:'',
        clients:server.clients.size,
      })
    },
  })
  server.humanoitChecks=checks
  activeServer=server
  server.on('connection',socket=>{
    if(stopping||clientEnded||records.size>=4){socket.terminate();return}
    const token=nextWsToken++
    const record={socket,conn:null,queue:[],size:0}
    records.set(token,record)
    socket.on('error',()=>{try{socket.terminate()}catch{}})
    socket.on('message',(data,isBinary)=>{
      const buffer=Buffer.isBuffer(data)?data:Array.isArray(data)?Buffer.concat(data):Buffer.from(data)
      socketMessage(record,buffer,isBinary)
    })
    socket.on('close',code=>{
      if(record.conn!==null){
        connRecords.delete(record.conn)
        writeChild({event:'socket_close',conn:record.conn,status:code,now:Date.now()})
      }
      records.delete(token)
    })
    writeChild({event:'socket_open',ws:token,now:Date.now()})
  })
  server.on('error',error=>{
    if(activeServer!==server)return
    activeServer=null
    for(const finish of checks.values())finish(false)
    checks.clear()
    writeChild({event:'listener_error',kind:error&&error.code==='EADDRINUSE'?'AddrInUse':'Other',now:Date.now()})
  })
}

function validateEffect(envelope){
  const id=typeof envelope.id==='string'?envelope.id:null
  if(id===null||typeof envelope.json!=='string'||(envelope.direction!=='input'&&envelope.direction!=='output'))return
  let ok=false
  let json=null
  let error='Invalid editor arguments.'
  try{
    if(typeof envelope.name!=='string'||!Object.hasOwn(commands,envelope.name))throw Error('Unknown editor command.')
    const specification=commands[envelope.name]
    const schema=envelope.direction==='input'?specification?.inputSchema:(specification?.outputSchema??stateSchema)
    if(!schema||typeof schema.parse!=='function'||typeof schema.safeParse!=='function')throw Error('Validator unavailable.')
    const input=JSON.parse(envelope.json)
    if(envelope.direction==='input'){
      const parsed=schema.parse(input)
      json=JSON.stringify(parsed)
      ok=true
    }else{
      const parsed=schema.safeParse(input)
      if(parsed.success){
        json=JSON.stringify(parsed.data)
        ok=true
      }else{
        error='Invalid editor result.'
      }
    }
  }catch(reason){
    if(reason instanceof Error&&typeof reason.message==='string')error=reason.message
    ok=false
  }
  const reply={event:'validation_result',id,ok,now:Date.now()}
  if(ok)reply.json=json
  else if(envelope.direction==='input')reply.error=error
  writeChild(reply)
}

function handleEffect(envelope){
  switch(envelope.effect){
    case 'open_listener':
      if(mcpPorts.includes(envelope.port))openListener(envelope.port)
      else failClosed('Invalid listener effect.')
      break
    case 'close_listener':
      closeActiveServer()
      break
    case 'send_text':{
      const record=connRecords.get(envelope.conn)
      if(!record||record.conn===null||typeof envelope.text!=='string')break
      const socket=record.socket
      if(socket.readyState===socket.OPEN)socket.send(envelope.text,error=>{if(error){try{socket.terminate()}catch{}}})
      break
    }
    case 'terminate_socket':{
      const record=connRecords.get(envelope.conn)
      if(record){try{record.socket.terminate()}catch{}}
      break
    }
    case 'verify_result':{
      const server=activeServer
      const finish=server?.humanoitChecks?.get(envelope.id)
      if(finish)finish(Boolean(envelope.accept))
      break
    }
    case 'map_ws':{
      const record=records.get(envelope.ws)
      if(!record||record.conn!==null)break
      record.conn=envelope.conn
      connRecords.set(envelope.conn,record)
      for(const message of record.queue)writeChild({...message,conn:record.conn})
      record.queue.length=0
      break
    }
    case 'reject_ws':{
      const record=records.get(envelope.ws)
      if(record){try{record.socket.terminate()}catch{}}
      break
    }
    case 'validate':
      validateEffect(envelope)
      break
    case 'exit':
      if(!stopping){
        stopping=true
        terminateAll()
      }
      break
    default:failClosed('Unknown transport effect.')
  }
}

function handleChildLine(line){
  if(line.length===0)return
  let envelope
  try{envelope=JSON.parse(line)}catch{
    failClosed('Invalid native transport response.')
    return
  }
  if(!envelope||typeof envelope!=='object'){failClosed('Invalid native transport response.');return}
  if(envelope.kind==='rpc'){
    if(typeof envelope.text==='string'){
      if(!process.stdout.write(envelope.text+'\n'))child.stdout.pause()
    }
    else failClosed('Invalid RPC envelope.')
  }else if(envelope.kind==='log'){
    if(typeof envelope.text==='string')process.stderr.write(envelope.text+'\n')
  }else if(envelope.kind==='effect'){
    handleEffect(envelope)
  }else if(envelope.kind==='fatal'){
    failClosed(typeof envelope.message==='string'?envelope.message:'Native MCP startup failed.')
  }else failClosed('Invalid native transport envelope.')
}

process.stdout.on('drain',()=>child.stdout.resume())
process.stdout.on('error',()=>failClosed('MCP output closed.'))
child.stdout.setEncoding('utf8')
child.stdout.on('data',chunk=>{
  childBuffer+=chunk
  if(childBuffer.length>3*MAX_OUTPUT){failClosed('Invalid native message size.');return}
  for(;;){
    const at=childBuffer.indexOf('\n')
    if(at<0)break
    const line=childBuffer.slice(0,at)
    childBuffer=childBuffer.slice(at+1)
    if(!stopping)handleChildLine(line)
  }
})

child.on('error',()=>{
  failClosed('Could not start the native Humanoit MCP binary.')
})
child.on('close',(code,signal)=>{
  childExited=true
  if(tickTimer){clearInterval(tickTimer);tickTimer=null}
  closeActiveServer()
  process.stdin.removeAllListeners('data')
  try{process.stdin.pause()}catch{}
  if(!stopping){
    stopping=true
    process.exitCode=(typeof code==='number'&&code!==0)?code:(signal?1:0)
    if(code!==0)process.stderr.write('Humanoit MCP: native process exited unexpectedly.\n')
    try{process.stdin.destroy()}catch{}
  }
})

process.stdin.on('data',chunk=>{
  if(stopping)return
  stdinBuffer=stdinBuffer.length?Buffer.concat([stdinBuffer,chunk]):chunk
  for(;;){
    const at=stdinBuffer.indexOf(0x0a)
    if(at<0)break
    let line=stdinBuffer.subarray(0,at).toString('utf8')
    if(line.endsWith('\r'))line=line.slice(0,-1)
    stdinBuffer=stdinBuffer.subarray(at+1)
    if(Buffer.byteLength(line)>MAX_STDIO_LINE){failClosed('MCP request exceeded the maximum line size.');return}
    writeChild({event:'rpc',text:line,now:Date.now()})
  }
  if(stdinBuffer.length>MAX_STDIO_LINE){failClosed('MCP request exceeded the maximum line size.')}
})
function endClient(){
  if(stopping||clientEnded)return
  writeChild({event:'eof',now:Date.now()})
  clientEnded=true
  clearInterval(tickTimer)
  child.stdin.end()
}
process.stdin.on('end',endClient)
process.stdin.on('error',endClient)
process.on('SIGINT',()=>{stopping=true;terminateAll();process.exitCode=130})
process.on('SIGTERM',()=>{stopping=true;terminateAll();process.exitCode=143})

writeChild({
  event:'init',
  origin:originArg,
  profile:profileArg,
  serverPath:location('./server.mjs'),
  catalog:{version:1,tools:toolCatalog(),guides:{},hairBrief},
  repoRoot,
  platform:process.platform,
  home:process.platform==='win32'?homedir():(process.env.HOME||homedir()),
  localAppData:process.env.LOCALAPPDATA??null,
  xdgConfigHome:process.env.XDG_CONFIG_HOME??null,
  debug:process.env.HUMANOIT_MCP_DEBUG==='1',
  now:Date.now(),
})
tickTimer=setInterval(()=>{
  if(!stopping&&!childExited)writeChild({event:'tick',now:Date.now()})
},TICK_MS)
tickTimer.unref?.()
