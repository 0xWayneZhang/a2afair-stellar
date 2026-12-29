import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {invoiceResult} from './invoice-task.js'
import {createMarket} from './market.js'
import {checkProof} from './protocol.js'

const local=fileURLToPath(new URL('.',import.meta.url))
const text=name=>read(join(local,name),'utf8')
export function buildSite(out,product=false) {
  const records={}
  for(const key of ['release','refund']){
    const record=JSON.parse(text(key+'.json'))
    if(record.mode!==key) throw Error('Incorrect receipt group')
    checkProof(record)
    records[key]=record
  }
  const sdkRoot=resolve(dirname(createRequire(import.meta.url).resolve('@stellar/stellar-sdk')),'../..')
  const walletPath=createRequire(import.meta.url).resolve('@stellar/varial-sdk')
  const walletSdk=read(walletPath,'utf8').replace(/^.*sourceMappingURL=.*$/gm,'')
  const js=walletSdk+'\n;\n'+createMarket.toString()+'\n'+invoiceResult.toString()+'\n'+text('proof-source.js').replace('/*records*/null',()=>JSON.stringify(records).replaceAll('<','\\u003c'))
  const html=product?text('proof.html').replace('lang="en"','lang="zh-CN"').replace('id="home"','id="home" data-site="true"'):text('proof.html')
  const css=text('proof.css')
  mkdirSync(out,{recursive:true})
  const save=(name,body)=>write(join(out,name),body)
  save('proof.js',js)
  save('proof.css',css)
  save('stellar-sdk.min.js',read(join(sdkRoot,'dist/stellar-sdk.min.js')))
  save('stellar-sdk-license.txt',read(join(sdkRoot,'LICENSE'),'utf8')+'\n\nVarial SDK (Apache-2.0)\n'+read(resolve(dirname(walletPath),'../NOTICE.md'),'utf8'))
  save('index.html',html)
  if (!product) {
    for (const file of ['demo.html','demo.css','a2afair-mark.svg','demo-poster.jpg','a2afair-stellar-demo.mp4']) {
      save(file,read(join(local,file)))
    }
  }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) buildSite(join(local,'dist'))
