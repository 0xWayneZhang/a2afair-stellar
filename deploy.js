// Deploy a fresh instance to Stellar Testnet. No admin account or retained keys.
import {readFileSync} from 'node:fs'
import * as s from '@stellar/stellar-sdk'
const server=new s.rpc.Server('https://soroban-testnet.stellar.org')
const networkPassphrase=s.Networks.TESTNET
if((await server.getNetwork()).passphrase!==networkPassphrase) throw Error('Wrong network')
const wasm=readFileSync(process.argv[2]||'target/wasm32v1-none/release/a2afair.wasm')
const hash=s.hash(wasm)
console.log('WASM',Buffer.from(hash).toString('hex'))
const key=s.Keypair.random()
const who=key.publicKey()
const fund=await fetch('https://friendbot.stellar.org/?addr='+who)
if(!fund.ok) throw Error('Friendbot '+fund.status)
async function submit(op) {
  const a=await server.getAccount(who)
  const tx=await server.prepareTransaction(new s.TransactionBuilder(a,{networkPassphrase,fee:'1000'})
    .addOperation(op).setTimeout(180).build())
  tx.sign(key)
  const sent=await server.sendTransaction(tx)
  console.log(sent.status,sent.hash)
  if(sent.status!=='PENDING') throw Error('Submission failed')
  const r=await server.pollTransaction(sent.hash,{attempts:20})
  if(r.status!=='SUCCESS') throw Error(r.status)
  return s.scValToNative(r.returnValue)
}
await submit(s.Operation.uploadContractWasm({wasm}))
const contract=await submit(s.Operation.createCustomContract({address:new s.Address(who),wasmHash:hash}))
console.log('Contract',String(contract))
