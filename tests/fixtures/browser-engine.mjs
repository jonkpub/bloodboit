// Bundle a real browser entry point, including the asynchronous Blood
// engine. Playwright supplies all responses; no server or network required.
import {build} from 'esbuild'

export async function browserEngine(page,entry){
  const {outputFiles}=await build({
    stdin:{resolveDir:process.cwd(),contents:entry},
    bundle:true,write:false,format:'esm',target:'es2022'
  })
  const base='https://editor.test/'
  await page.route('**/*',async route=>{
    switch(route.request().url()){
      case base:return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Editor test</title>'})
      case base+'entry.js':return route.fulfill({contentType:'text/javascript',body:outputFiles[0].text})
      case base+'output/blood/humanoit.wasm':
        return route.fulfill({contentType:'application/wasm',path:'output/blood/humanoit.wasm'})
      default:return route.abort()
    }
  })
  await page.goto(base)
  await page.evaluate(()=>import('/entry.js').then(()=>{}))
}
