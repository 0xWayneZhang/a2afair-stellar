import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verify } from './verify.js'
import { approve } from './protocol.js'
import { Networks, TransactionBuilder } from '@stellar/stellar-sdk'

const load=mode=>JSON.parse(readFileSync(new URL(mode+'.json',import.meta.url)))
for(const mode of ['release','refund']) {
  test(mode+' transaction envelopes match terms, source, chain, operations, signatures and time bounds',async()=>{
    await verify(load(mode))
  })
}
for(const [label,alter] of [
  ['wrong network',p=>p.network=Networks.PUBLIC],
  ['swapped provider',p=>p.terms.provider=p.terms.buyer],
  ['changed amount',p=>p.terms.amount='300.0000000'],
  ['later deadline',p=>p.terms.deadline++],
  ['wrong balance',p=>p.balanceId='00000000'+'aa'.repeat(32)],
  ['changed invoice total',p=>p.delivery.total++],
  ['missing receipt',p=>p.receipts.shift()],
  ['mismatched hash',p=>p.receipts[2].hash='a'.repeat(64)],
  ['missing second signature',p=>{
    const tx=TransactionBuilder.fromXDR(p.receipts[2].envelope,Networks.TESTNET)
    tx.signatures.pop()
    p.receipts[2].envelope=tx.toXDR()
  }]
]) test('reject '+label,async()=>{
  const proof=load('release')
  alter(proof)
  await assert.rejects(verify(proof))
})
test('right total with wrong breakdown fails acceptance',()=>{
  assert.throws(()=>approve(load('release').terms,{items:[17,26,30],total:73}))
})

import * as sdk from '@stellar/stellar-sdk'
import { createEngine } from './engine.js'
import { run } from './protocol.js'

test('invalid delivery and unknown modes fail before funding',async t=>{
  const calls=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected request')})
  await assert.rejects(run('release',()=>{},{items:[17,26,30],total:73}),/Delivery/)
  await assert.rejects(run('mainnet'),/Unknown path/)
  assert.equal(calls.mock.callCount(),0)
})

test('reject out-of-order ledger numbers on both paths',async()=>{
  for (const name of ['release','refund']) {
    const proof=load(name)
    proof.receipts[2].ledger=proof.receipts[1].ledger
    await assert.rejects(verify(proof),/ledger order/)
  }
})

test('reject wrong signature hint even if the transaction hash is unchanged',async()=>{
  const p=load('refund')
  const tx=TransactionBuilder.fromXDR(p.receipts[2].envelope,Networks.TESTNET)
  tx.signatures[0].hint.value[0]^=1
  p.receipts[2].envelope=tx.toXDR()
  await assert.rejects(verify(p),/signature/)
})

test('online check rejects an unsuccessful or inconsistent Horizon record',async t=>{
  const proof=load('release'),r=proof.receipts[0]
  for(const changes of [{successful:false},{hash:'different'},{ledger:1},{envelope_xdr:'bad'}]) {
    const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({
      successful:true,hash:r.hash,ledger:r.ledger,envelope_xdr:r.envelope,...changes
    }))
    await assert.rejects(verify(proof,true),/Horizon receipt mismatch/)
    fetch.mock.restore()
  }
})

test('fresh release submits exactly three signed transactions to a mock testnet server',async t=>{
  let ledger=1000
  const api=createEngine({...sdk,Horizon:{Server:class {
    constructor(url){assert.equal(url,'https://horizon-testnet.stellar.org')}
    loadAccount(key){return new sdk.Account(key,String(ledger))}
    submitTransaction(tx){
      ledger++
      return {successful:true,hash:Buffer.from(tx.hash()).toString('hex'),ledger}
    }
  }}})
  t.mock.method(globalThis,'fetch',async url=>{
    if(url===api.horizon) return Response.json({network_passphrase:Networks.TESTNET})
    assert.match(url,/^https:\/\/friendbot\.stellar\.org\/\?addr=G[A-Z2-7]{55}$/)
    return Response.json({})
  })
  const proof=await api.run('release')
  await verify(proof)
  assert.equal(ledger,1003)
  assert.doesNotMatch(JSON.stringify(proof),/"S[A-Z2-7]{55}"/)
})
