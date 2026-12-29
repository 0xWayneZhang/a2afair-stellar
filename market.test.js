import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as sdk from '@stellar/stellar-sdk'
import {createMarket} from './market.js'
const m=createMarket(sdk), a=sdk.Keypair.random(), b=sdk.Keypair.random()
const buyer=a.publicKey(), worker=b.publicKey(), stranger=sdk.Keypair.random().publicKey()
const networkPassphrase=sdk.Networks.TESTNET
const order={buyer,worker,due:100,review_end:200}
const allowed=(state,who,t=50)=>m.actions({...order,state},who,t)
test('stroops are exact at both boundaries',()=>{
 for(const v of ['0.0000001','1.002','1000'])assert.equal(m.display(m.amount(v)),v)
 for(const v of ['0','-1','1e2','1.33333333','1000.0000001','1,000',' 1'])assert.throws(()=>m.amount(v))
})
test('prevent invalid terms, participant mixups and secrets before signing',()=>{
 const x={worker,amount:'1',title:'title',brief:'details',due:100}
 assert.ok(m.call(buyer,'post',x))
 for(const v of [{worker:buyer},{worker:'0x12'},{brief:' '},{title:'任'.repeat(41)},{brief:b.secret()}]){
  assert.throws(()=>m.call(buyer,'post',{...x,...v}))
 }
 assert.throws(()=>m.call(buyer,'approve',{id:-1}))
 assert.throws(()=>m.call(buyer,'withdraw',{id:1}))
})
test('open and restricted offers',()=>{
 assert.deepEqual(allowed(0,buyer),['refund'])
 assert.deepEqual(allowed(0,worker),['take'])
 assert.deepEqual(allowed(0,worker,100),[])
 assert.deepEqual(allowed(0,stranger),[])
 assert.deepEqual(m.actions({...order,state:0,worker:null},stranger,10),['take'])
})
test('delivery cutoff excludes late work and early recovery',()=>{
 assert.deepEqual(allowed(1,buyer,99),[])
 assert.deepEqual(allowed(1,buyer,100),['refund'])
 assert.deepEqual(allowed(1,worker,99),['deliver','concede'])
 assert.deepEqual(allowed(1,worker,100),['concede'])
})
test('exact review cutoff and disputed balances',()=>{
 assert.deepEqual(allowed(2,buyer,199),['approve','dispute'])
 assert.deepEqual(allowed(2,buyer,200),['approve'])
 assert.deepEqual(allowed(2,worker,199),[])
 assert.deepEqual(allowed(2,worker,200),['claim'])
 assert.deepEqual(allowed(5,worker,201),['concede'])
 assert.deepEqual(allowed(5,buyer,201),['approve'])
})
test('no unrelated wallet action or terminal replay',()=>{
 for(const who of [buyer,worker,stranger])for(const state of [3,4])assert.deepEqual(allowed(state,who),[])
 for(let state=0;state<=5;state++)assert.deepEqual(allowed(state,stranger),[])
})
function tx(id=5) {
 return new sdk.TransactionBuilder(new sdk.Account(buyer,'999'),{networkPassphrase,fee:'1000'})
 .addOperation(m.call(buyer,'approve',{id})).setTimeout(180).build()
}
function testWallet(overrides={}){
 return {who:buyer,api:{
  async getAddress(){return {address:buyer}},
  async getNetworkDetails(){return {networkPassphrase}},
  async signTransaction(envelope,settings){
   assert.equal(settings.address,buyer)
   assert.equal(settings.networkPassphrase,networkPassphrase)
   const signed=sdk.TransactionBuilder.fromXDR(envelope,networkPassphrase)
   signed.sign(a)
   return {signedTxXdr:signed.toXDR(),signerAddress:buyer}
  },...overrides}}
}
test('wallet accepts a verified testnet transaction',async()=>{
 const signed=await m.sign(tx(),testWallet())
 assert.equal(signed.signatures.length,1)
})
test('mainnet rejected before signature request',async()=>{
 let called=false
 await assert.rejects(m.sign(tx(),testWallet({
  getNetworkDetails:async()=>({networkPassphrase:sdk.Networks.PUBLIC}),
  signTransaction:async()=>{called=true}
 })),/network/)
 assert.equal(called,false)
})
test('declined request, account switch and changed envelope stop submission',async()=>{
 let first=true
 await assert.rejects(m.sign(tx(),testWallet({signTransaction:async()=>({error:'no'})})),/refused/)
 await assert.rejects(m.sign(tx(),testWallet({getAddress:async()=>{const address=first?buyer:worker;first=false;return {address}}})),/account/)
 const other=tx(7);other.sign(a)
 await assert.rejects(m.sign(tx(),testWallet({signTransaction:async()=>({signedTxXdr:other.toXDR()})})),/changed/)
 const unsigned=tx()
 await assert.rejects(m.sign(unsigned,testWallet({signTransaction:async()=>({signedTxXdr:unsigned.toXDR()})})),/signature/)
})
