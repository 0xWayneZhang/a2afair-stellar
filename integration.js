// Opt-in public Testnet integration. In-memory keys are never logged or saved.
import * as sdk from '@stellar/stellar-sdk'
import {createMarket} from './market.js'
import {createProvider, testnetWallet} from './provider.js'
import assert from 'node:assert/strict'
const m=createMarket(sdk)
async function account() {
  const pair=sdk.Keypair.random(),who=pair.publicKey()
  const r=await fetch('https://friendbot.stellar.org/?addr='+who,{signal:AbortSignal.timeout(25000)})
  if(!r.ok) throw Error('Friendbot HTTP '+r.status)
  return testnetWallet(sdk, pair)
}
const buyer=await account(),worker=await account()
const now=()=>Math.floor(Date.now()/1000)
async function send(wallet,action,params){
  const receipt=await m.transact(wallet,action,params,(step,v)=>{if(step==='signing') console.log('Fee limit',v)})
  console.log(receipt.id,action,receipt.ledger,receipt.hash)
  return receipt
}
const automated = process.argv.includes('--agent')
const order={title:'Reconcile three invoice amounts',brief:automated
  ? JSON.stringify({type:'invoice.sum.v1',amounts:['17.35','25.80','31.12']})
  : 'Return 17, 25 and 31 in order, then their sum. Public Testnet integration check.',
  amount:'3',due:now()+1800,worker:worker.who}
const {id}=await send(buyer,'post',order)
assert.equal((await m.read(id)).amount,30000000n)
assert.equal((await m.list([id]))[0].worker,worker.who)
if (automated) {
  const provider=createProvider(m,worker,{
    buyer:buyer.who,orderId:id,minReward:m.amount('1'),maxFee:m.amount('0.1'),maxFees:m.amount('1')
  },event=>console.log(JSON.stringify(event)))
  assert.deepEqual(await provider.tick(),{status:'delivered',id})
  assert.deepEqual(await provider.tick(),{status:'complete',id})
  const delivered=await m.read(id)
  assert.equal(delivered.state,2)
  assert.deepEqual(JSON.parse(delivered.delivery),{
    type:'invoice.sum.v1',amounts:['17.35','25.80','31.12'],total:'74.27'
  })
} else {
  await send(worker,'take',{id})
  await send(worker,'deliver',{id,text:'17 + 25 + 31 = 73'})
}
const paid=await send(buyer,'approve',{id})
assert.equal((await m.read(id)).state,3)
if (automated) {
  const response=await fetch('https://horizon-testnet.stellar.org/transactions/'+paid.hash+'/operations',
    {signal:AbortSignal.timeout(15000)})
  assert.ok(response.ok)
  const operations=(await response.json())._embedded.records
  assert.ok(operations.some(op=>op.asset_balance_changes?.some(change=>
    change.type==='transfer' && change.from===m.contractId && change.to===worker.who && change.amount==='3.0000000'
  )))
  console.log('Verified agent delivery and payout for task #'+id)
} else {
  const b=await send(buyer,'post',{...order,title:'Public order cancellation check',worker:'',amount:'1'})
  await send(buyer,'refund',b)
  assert.equal((await m.read(b.id)).state,4)
  console.log('Verified payment and refund',await m.read(0))
}
