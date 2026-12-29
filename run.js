import {writeFile} from 'node:fs/promises'
import {horizon,run,verify} from './protocol.js'

const proof=await run(process.argv[2]??'release',(stage,info)=>{
  console.log(stage==='receipt'?horizon+'/transactions/'+info:stage)
})
const path=proof.mode+'-'+proof.receipts[2].hash.slice(0,12)+'.json'
await writeFile(path,JSON.stringify(proof,null,2)+'\n',{flag:'wx'})
console.log('Saved',path)
await verify(proof,true)
console.log('Verified against Horizon')
