// Opt-in public Testnet integration. In-memory keys are never logged or saved.
import * as sdk from '@stellar/stellar-sdk'
import {createMarket} from './market.js'
import assert from 'node:assert/strict'
const m=createMarket(sdk)
async function account() {
  const pair=sdk.Keypair.random(),who=pair.publicKey()
  const r=await fetch('https://friendbot.stellar.org/?addr='+who)
  if(!r.ok) throw Error('Friendbot HTTP '+r.status)
  return {who,api:{
    getAddress:async()=>({address:who}),
    getNetworkDetails:async()=>({networkPassphrase:sdk.Networks.TESTNET}),
    async signTransaction(xdr,options){
      assert.equal(options.address,who)
      assert.equal(options.networkPassphrase,sdk.Networks.TESTNET)
      const tx=sdk.TransactionBuilder.fromXDR(xdr,sdk.Networks.TESTNET)
      tx.sign(pair)
      return {signedTxXdr:tx.toXDR(),signerAddress:who}
    }
  }}
}
const buyer=await account(),worker=await account()
const now=()=>Math.floor(Date.now()/1000)
async function send(wallet,action,params){
  const receipt=await m.transact(wallet,action,params,(step,v)=>{if(step==='signing') console.log('Fee limit',v)})
  console.log(receipt.id,action,receipt.ledger,receipt.hash)
  return receipt
}
const order={title:'Reconcile three invoice amounts',brief:'Return 17, 25 and 31 in order, then their sum. Public Testnet integration check.',amount:'3',due:now()+1800,worker:worker.who}
const {id}=await send(buyer,'post',order)
assert.equal((await m.read(id)).amount,30000000n)
assert.equal((await m.list([id]))[0].worker,worker.who)
await send(worker,'take',{id})
await send(worker,'deliver',{id,text:'17 + 25 + 31 = 73'})
await send(buyer,'approve',{id})
assert.equal((await m.read(id)).state,3)
const b=await send(buyer,'post',{...order,title:'Public order cancellation check',worker:'',amount:'1'})
await send(buyer,'refund',b)
assert.equal((await m.read(b.id)).state,4)
console.log('Verified payment and refund',await m.read(0))
