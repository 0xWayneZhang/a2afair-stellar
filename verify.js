import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {verify} from './protocol.js'
export {verify}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const paths=process.argv.slice(2)
  for(const file of paths.length?paths:['release.json','refund.json']) {
    const data=JSON.parse(await readFile(paths.length?file:new URL(file,import.meta.url),'utf8'))
    if(!paths.length) assert.equal(data.mode+'.json',file)
    await verify(data,true)
    console.log(file,'verified against Stellar Testnet')
  }
}
