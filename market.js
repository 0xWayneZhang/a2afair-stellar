// Shared by the wallet UI and headless agent clients. Amounts use integer stroops.
export function createMarket(s, contractId='CATK5UHTH7IQ5S6YNNOLGNEHFCQIZ4JRKMCHDWDW2SRBDN47ECS6KBBV') {
  const networkPassphrase=s.Networks.TESTNET
  const rpc=new s.rpc.Server('https://soroban-testnet.stellar.org',{timeout:25000})
  const contract=new s.Contract(contractId)
  const address=v=>new s.Address(v).toScVal()
  const sc=(v,type)=>s.nativeToScVal(v,{type})
  const key=id=>sc(id,'u32')
  const hex=b=>Array.from(b,n=>n.toString(16).padStart(2,'0')).join('')
  const check=(ok,error)=>{if(!ok) throw Error(error)}
  const valid=a=>typeof a==='string' && s.StrKey.isValidEd25519PublicKey(a)
  function amount(input) {
    check(/^\d{1,4}(\.\d{1,7})?$/.test(input),'amount')
    const [whole,fraction='']=input.split('.')
    const result=BigInt(whole)*10000000n+BigInt(fraction.padEnd(7,'0'))
    check(result>0n&&result<=10000000000n,'amount')
    return result
  }
  function display(value) {
    const n=BigInt(value)
    return (n/10000000n)+('.'+String(n%10000000n).padStart(7,'0')).replace(/0+$/,'').replace(/\.$/,'')
  }
  function words(v,max) {
    check(typeof v==='string' && v.trim().length && new TextEncoder().encode(v.trim()).length<=max,'length')
    check(!/S[A-Z2-7]{55}|[\u202A-\u202E\u2066-\u2069]/.test(v),'unsafe')
    return sc(v.trim(),'string')
  }
  function call(who,action,x) {
    check(valid(who),'account')
    if(action==='post') {
      check(!x.worker || valid(x.worker) && x.worker!==who,'provider')
      check(Number.isSafeInteger(x.due) && x.due>0,'deadline')
      return contract.call(action,address(who),x.worker?address(x.worker):s.xdr.ScVal.scvVoid(),
        words(x.title,120),words(x.brief,1024),sc(amount(x.amount),'i128'),sc(BigInt(x.due),'u64'))
    }
    check(Number.isInteger(x.id)&&x.id>0&&x.id<=4294967295,'order')
    const args=[key(x.id)]
    if(action==='take') args.push(address(who))
    else if(action==='deliver'||action==='dispute') args.push(words(x.text,action==='deliver'?1536:512))
    else check(['approve','claim','refund','concede'].includes(action),'action')
    return contract.call(action,...args)
  }
  function actions(o,who,now) {
    if(!who) return []
    const buyer=o.buyer===who, worker=o.worker===who
    if(o.state===0) return buyer?['refund']:(!o.worker||worker)&&now<o.due?['take']:[]
    if(o.state===1) return buyer&&now>=o.due?['refund']:worker?(now<o.due?['deliver','concede']:['concede']):[]
    if(o.state===2) return buyer?(now<o.review_end?['approve','dispute']:['approve']):worker&&now>=o.review_end?['claim']:[]
    if(o.state===5) return buyer?['approve']:worker?['concede']:[]
    return []
  }
  async function session({api,who}) {
    const [a,n]=await Promise.all([api.getAddress(),api.getNetworkDetails()])
    check(!n.error&&n.networkPassphrase===networkPassphrase,'network')
    check(valid(who)&&!a.error&&a.address===who,'account')
  }
  async function sign(tx,wallet) {
    await session(wallet)
    const {who,api}=wallet
    check(tx.source===who && tx.networkPassphrase===networkPassphrase,'network')
    const result=await api.signTransaction(tx.toXDR(),{address:who,networkPassphrase})
    check(!result.error&&result.signedTxXdr,'refused')
    await session(wallet)
    const signed=s.TransactionBuilder.fromXDR(result.signedTxXdr,networkPassphrase)
    check(!result.signerAddress||result.signerAddress===who,'account')
    check(hex(tx.hash())===hex(signed.hash()),'changed')
    const k=s.Keypair.fromPublicKey(who)
    check(signed.signatures.length===1&&signed.signatures.some(sig=>
      hex(sig.hint.value)===hex(k.signatureHint())&&k.verify(tx.hash(),sig.signature)),'signature')
    return signed
  }
  async function transact(wallet,action,x,progress=()=>{}) {
    const op=call(wallet.who,action,x)
    await session(wallet)
    const [info,a]=await Promise.all([rpc.getNetwork(),rpc.getAccount(wallet.who)])
    check(info.passphrase===networkPassphrase,'network')
    const tx=await rpc.prepareTransaction(new s.TransactionBuilder(a,{networkPassphrase,fee:'1000'})
      .addOperation(op).setTimeout(180).build())
    check(BigInt(tx.fee)<=200000000n,'fee')
    await progress('signing',display(tx.fee))
    const signed=await sign(tx,wallet)
    const hash=hex(signed.hash())
    progress('sending',hash)
    const sent=await rpc.sendTransaction(signed)
    check(sent.hash===hash && ['PENDING','DUPLICATE'].includes(sent.status),'failed')
    const r=await rpc.pollTransaction(hash,{attempts:16,sleepStrategy:()=>1500})
    check(r.status==='SUCCESS',r.status==='NOT_FOUND'?'pending':'failed')
    return {id:action==='post'?s.scValToNative(r.returnValue):x.id,action,hash,ledger:r.ledger}
  }
  async function read(id) {
    const data=await rpc.getContractData(contractId,key(id))
    const value=s.scValToNative(data.val.value.val)
    return id?{id,...value}:value
  }
  async function list(ids) {
    if(!ids.length) return []
    const keys=ids.map(id=>s.xdr.LedgerKey.contractData(new s.xdr.LedgerKeyContractData({
      contract:contract.address().toScAddress(),key:key(id),durability:s.xdr.ContractDataDurability.persistent
    })))
    const {entries}=await rpc.getLedgerEntries(...keys)
    return entries.map(e=>({id:s.scValToNative(e.val.value.key),...s.scValToNative(e.val.value.val)}))
      .sort((a,b)=>b.id-a.id)
  }
  return {rpc,contractId,networkPassphrase,amount,display,valid,actions,call,session,sign,transact,read,list}
}
