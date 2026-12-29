// The same transaction rules run in the browser and the CLI.
export function createEngine(sdk) {
  const {Asset, Claimant, Memo, Networks, Operation: op, TransactionBuilder,
    Account, Keypair, StrKey, hash} = sdk
  const horizon = 'https://horizon-testnet.stellar.org'
  const network = Networks.TESTNET
  const asset = Asset.native()
  const hex = bytes => Array.from(bytes, x => x.toString(16).padStart(2,'0')).join('')
  const digest = value => hash(new TextEncoder().encode(JSON.stringify(value)))
  function requireMatch(ok, message) {
    if (!ok) throw new Error(message)
  }
  function terms({buyer, provider, joint, deadline}) {
    const keys = [buyer,provider,joint]
    requireMatch(new Set(keys).size === 3 && keys.every(k=>StrKey.isValidEd25519PublicKey(k)), 'Invalid participants')
    requireMatch(Number.isSafeInteger(deadline) && deadline>0, 'Invalid deadline')
    return {version:'bondrail-stellar-1',buyer,provider,joint,deadline,
      asset:'test XLM', amount:'3.0000000', invoices:[17,25,31],
      acceptance:'Return the three invoice amounts in order and their exact sum.'}
  }
  function approve(t, delivery) {
    const expected = {items:t.invoices,total:t.invoices.reduce((a,b)=>a+b,0)}
    requireMatch(JSON.stringify(delivery) === JSON.stringify(expected), 'Delivery does not match the invoice terms')
    return digest([hex(digest(t)),delivery])
  }
  function setup(t) {
    return [
      op.createAccount({destination:t.provider,startingBalance:'2'}),
      op.createAccount({destination:t.joint,startingBalance:'3'}),
      op.setOptions({source:t.joint,signer:{ed25519PublicKey:t.buyer,weight:1}}),
      op.setOptions({source:t.joint,signer:{ed25519PublicKey:t.provider,weight:1},
        masterWeight:0,lowThreshold:2,medThreshold:2,highThreshold:2})
    ]
  }
  function lock(t) {
    const before = Claimant.predicateBeforeAbsoluteTime(String(t.deadline))
    return [op.createClaimableBalance({asset,amount:t.amount,claimants:[
      new Claimant(t.joint,before),new Claimant(t.buyer,Claimant.predicateNot(before))]})]
  }
  function stage(name,t,balanceId,delivery) {
    switch(name) {
      case 'setup': return [setup(t),digest(t)]
      case 'lock': return [lock(t),digest(t)]
      case 'release': return [[op.claimClaimableBalance({source:t.joint,balanceId}),
        op.payment({source:t.joint,destination:t.provider,asset,amount:t.amount})],approve(t,delivery)]
      case 'refund': return [[op.claimClaimableBalance({source:t.buyer,balanceId})],digest(t)]
      default: throw new Error('Unknown stage')
    }
  }
  function transaction(account,step,t,balanceId,delivery) {
    const timebounds = step==='refund' ? {minTime:t.deadline,maxTime:t.deadline+240} : {minTime:0,maxTime:t.deadline-1}
    const [operations,memo] = stage(step,t,balanceId,delivery)
    const builder = new TransactionBuilder(account,{fee:'1000',networkPassphrase:network,timebounds})
    for(const operation of operations) builder.addOperation(operation)
    return builder.addMemo(Memo.hash(memo)).build()
  }

  // Rebuild every transaction before trusting its public hash or asking Horizon.
  function checkProof(proof) {
    const {receipts,mode,delivery,balanceId} = proof
    requireMatch(proof.network===network && ['release','refund'].includes(mode), 'Invalid network or path')
    requireMatch(Array.isArray(receipts) && receipts.length===3, 'Expected three receipts')
    const t = terms(proof.terms)
    requireMatch(JSON.stringify(proof.terms)===JSON.stringify(t), 'Terms changed')
    if(mode==='refund') requireMatch(delivery===null,'Unexpected delivery')
    let previous, lastLedger=0
    for(const [i,{step,hash:txHash,ledger,envelope}] of receipts.entries()) {
      requireMatch(step===['setup','lock',mode][i], 'Unexpected stage')
      requireMatch(Number.isSafeInteger(ledger) && ledger>lastLedger, 'Invalid ledger order')
      lastLedger=ledger
      const tx=TransactionBuilder.fromXDR(envelope,network)
      requireMatch(hex(tx.hash())===txHash,'Receipt hash mismatch')
      const sequence=BigInt(tx.sequence)
      if(previous!==undefined) requireMatch(sequence===previous+1n,'Sequence gap')
      previous=sequence
      const expected=transaction(new Account(t.buyer,String(sequence-1n)),step,t,balanceId,delivery)
      requireMatch(hex(expected.hash())===txHash,'Unexpected operation or memo')
      if(step==='lock') requireMatch(tx.getClaimableBalanceId(0)===balanceId,'Balance mismatch')
      const required=[t.buyer]
      if(step==='setup') required.push(t.joint)
      if(step==='release') required.push(t.provider)
      requireMatch(tx.signatures.length===required.length,'Signature count mismatch')
      for(const key of required) {
        const signer=Keypair.fromPublicKey(key)
        requireMatch(tx.signatures.some(s=>hex(s.hint.value)===hex(signer.signatureHint()) &&
          signer.verify(tx.hash(),s.signature)),'Invalid signature')
      }
    }
  }
  async function verify(proof,online=false) {
    checkProof(proof)
    if(!online) return
    for(const {hash,ledger,envelope} of proof.receipts) {
      const response=await fetch(horizon+'/transactions/'+hash,{signal:AbortSignal.timeout(15000)})
      requireMatch(response.ok,'Horizon HTTP '+response.status)
      const record=await response.json()
      requireMatch(record.successful===true && record.hash===hash &&
        record.envelope_xdr===envelope && record.ledger===ledger,'Horizon receipt mismatch')
    }
  }
  // Explicit testnet-only action. No supplied account, secret or destination accepted.
  async function run(mode,onProgress=()=>{},delivery={items:[17,25,31],total:73}) {
    requireMatch(['release','refund'].includes(mode),'Unknown path')
    const buyer=Keypair.random(), provider=Keypair.random(), joint=Keypair.random()
    const participants={buyer:buyer.publicKey(),provider:provider.publicKey(),joint:joint.publicKey()}
    if(mode==='release') approve(terms({...participants,deadline:1}),delivery)
    onProgress('fund')
    const root=await fetch(horizon,{signal:AbortSignal.timeout(15000)})
    requireMatch(root.ok && (await root.json()).network_passphrase===network,'Unexpected network')
    const funding=await fetch('https://friendbot.stellar.org/?addr='+participants.buyer,{signal:AbortSignal.timeout(60000)})
    requireMatch(funding.ok,'Friendbot HTTP '+funding.status)
    const server=new sdk.Horizon.Server(horizon,{timeout:60000})
    const now=()=>Math.floor(Date.now()/1000)
    const t=terms({...participants,deadline:now()+(mode==='release'?600:75)})
    const proof={network,terms:t,delivery:mode==='release'?delivery:null,mode,receipts:[]}
    for(const step of ['setup','lock',mode]) {
      if(step==='refund') {
        onProgress('wait',t.deadline+6)
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,t.deadline+6-now())*1000))
      }
      onProgress(step)
      const account=await server.loadAccount(t.buyer)
      const tx=transaction(account,step,t,proof.balanceId,proof.delivery)
      tx.sign(buyer)
      if(step==='setup') tx.sign(joint)
      if(step==='release') tx.sign(provider)
      const result=await server.submitTransaction(tx)
      requireMatch(result.successful===true && result.hash===hex(tx.hash()),'Unexpected Horizon result')
      if(step==='lock') proof.balanceId=tx.getClaimableBalanceId(0)
      proof.receipts.push({step,hash:result.hash,ledger:result.ledger,envelope:tx.toXDR()})
      onProgress('receipt',result.hash)
    }
    checkProof(proof)
    return proof
  }
  return {horizon,network,terms,approve,transaction,checkProof,verify,run}
}
