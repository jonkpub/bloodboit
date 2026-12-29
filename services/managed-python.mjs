import {request} from '../src/blood.js'
// Only run from the explicit Companion setup action. A private managed Python
// keeps the user's Python, PATH, registry and other Companion features intact.
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {promisify} from 'node:util'

const execute=promisify(execFile)
// The same pinned runtime targets are available offline through the CLI.
// All process creation and explicit downloads remain in this host.
const runtime=request('assets.targets')
export const {version,pythonVersion}=runtime
export const pythonTargets=Object.fromEntries(runtime.targets.map(({key,...target})=>[key,target]))

export function managedPython(home,platform=process.platform){
  return resolve(home,'env/.venv',platform==='win32'?'Scripts/python.exe':'bin/python')
}

async function downloadUv(target,work,signal){
  const url='https://github.com/astral-sh/uv/releases/download/'+version+'/'+target.archive
  const timeout=AbortSignal.timeout(180000)
  const response=await fetch(url,{signal:signal?AbortSignal.any([timeout,signal]):timeout})
  if(!response.ok)throw Error('Could not download the Python installer. Check access to GitHub and try again.')
  const data=Buffer.alloc(target.size)
  let offset=0
  for await(const chunk of response.body){
    if(offset+chunk.length>data.length)throw Error('Unexpected Python installer size.')
    data.set(chunk,offset);offset+=chunk.length
  }
  if(offset!==target.size||createHash('sha256').update(data).digest('hex')!==target.sha256)
    throw Error('The Python installer failed its integrity check. Try setup again.')
  await writeFile(join(work,target.archive),data)
}

export async function installManagedPython(home,{progress=()=>{},signal,wheels,check}){
  signal?.throwIfAborted()
  const target=pythonTargets[process.platform+'-'+process.arch]
  if(!target)throw Error('Unsupported platform for automatic Python installation.')
  const windows=process.platform==='win32'
  const system=windows?join(process.env.SystemRoot||'C:\\Windows','System32'):'/usr/bin'
  const root=resolve(home,'env'),python=managedPython(home)
  await mkdir(root,{recursive:true,mode:0o700})
  const work=await mkdtemp(join(root,'.setup-'))
  // Deliberately don't inherit pip indexes, Python environment variables,
  // UV_* overrides, access tokens or application secrets.
  const env={
    LANG:'en_US.UTF-8',HOME:work,TMPDIR:work,PATH:system,
    UV_NO_CONFIG:'1',UV_NO_PROGRESS:'1',UV_CACHE_DIR:join(work,'cache'),
    UV_PYTHON_INSTALL_DIR:join(root,'python'),UV_HTTP_TIMEOUT:'240',
    HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',
  }
  if(windows)Object.assign(env,{SystemRoot:process.env.SystemRoot||'C:\\Windows',
    USERPROFILE:work,TEMP:work,TMP:work,LOCALAPPDATA:work,APPDATA:work})
  async function run(program,args,timeout=300000){
    return (await execute(program,args,{cwd:work,env,signal,timeout,windowsHide:true})).stdout.trim()
  }
  let action='Downloading the Python installer'
  function stage(message){action=message;progress({message})}
  try{
    stage(action)
    await downloadUv(target,work,signal)
    const binary=windows?'uv.exe':target.archive.slice(0,-7)+'/uv'
    await run(join(system,windows?'tar.exe':'tar'),['-xf',target.archive,binary])
    const uv=join(work,binary)
    stage('Installing Python '+pythonVersion)
    await run(uv,['python','install','--no-bin','--no-registry',pythonVersion])
    await run(uv,['venv','--managed-python','--no-python-downloads','--python',pythonVersion,
      '--allow-existing',join(root,'.venv')])
    const {requirements,message}=await wheels(target,system)
    stage(message)
    await run(uv,['pip','install','--python',python,'--no-index','--require-hashes',
      '--no-build','--requirements',requirements],3600000)
    stage('Checking the installed Python packages')
    await run(uv,['pip','check','--python',python])
    return await check({python,run})
  }catch(error){
    signal?.throwIfAborted()
    if(error.name==='AbortError')throw error
    if(error.stderr===undefined&&error.code===undefined&&!(error instanceof TypeError))throw error
    const storage=/no space|disk full|not enough space/i.test(error.stderr??'')
    const advice=storage?'Free up disk space and try setup again.':
      windows&&action.startsWith('Checking')?'Check the Microsoft Visual C++ x64 runtime, then try again.':
      'Check your connection and free disk space, then try setup again.'
    throw Error(action+' failed. '+advice,{cause:error})
  }finally{
    await rm(work,{recursive:true,force:true,maxRetries:3})
  }
}
