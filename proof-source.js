;(()=>{
'use strict'
const m=createMarket(globalThis.StellarSdk), $=id=>document.getElementById(id)
const dialog=$('modal'),body=$('body'),controls=$('controls')
const base='https://stellar.expert/explorer/testnet/'
const docs='https://github.com/stellar/freighter-developer-docs/blob/main/extension/installation.md'
const receipts={
  1:[['post','9a0cd9d883d453b2732defe83d4293fdf4c710058252fff97ec474837f3ad112'],['take','50ed865ee291ae66db92142f58ba00b5dc3ae424ad1ff46da1e0f0372b26a87b'],['deliver','3ca3f0bd24863c5f84c39d6b323b7f68b83f2919b1ab1a4a029f838acc21ed2b'],['approve','4bf4cecec08826104acd4e44b32bd02ef2e3c475b4501caf4e6fd28363fa55d4']],
  2:[['post','b85e4f1ceb97b9be311440abbbc17126a9c480f1febd7fdcfa9a51c5ff2cf6eb'],['refund','3576161c55bbdb3e8b96e3249b4845c737f106b1c2a256a4bd13a6d1d5a77b26']],
  3:[['post','e30cc59d621283de0ef59b7982b2c9f86206561ea9a1c50950ea8469aabb303c'],['take','b4af37ca81dc434bfe823632549da87f2dc7489b17bc709f97ffe2ca2dd56549'],['refund','42fbb286cb4ce8d2c6020fb6115f36075ff7895e27227d065061c6cf2b0924b1']],
  4:[['post','3c823dc739b732302067314cfd7d0971277a42cd82441d614980c1ac349b7c0a'],['take','b06f6a58774ca881b725fac1d1c264d7b4e417637b83db294ac5ef4f3a313107'],['deliver','451a767109e63d7c43a31c0a4fb4f02c26e6bd0fdfdef2248e53996c7b176347'],['dispute','619cb04f75c18f041b3d23b3798174a75dbbd92a4b991968cc5d45e3893e039d'],['concede','9401f2306ca52642980c2f2ab6f4a38e659d55230a6e7b65bd2c63cc75356887']],
  5:[['post','82fe2aa5db7083f3d429a19228f04323f70b6dbf5f9f717503089b9b8aa359f6'],['take','3904e909c7dd93dad6844bbce096bd22613e42917ad244ebe1c358df744ab866'],['deliver','bbcbaf0fa28735ca2197b801e853a462cce95273b0ac8caa902842bcd256c446'],['approve','e1e0ff6e85d94f8282e27b0e20038252ff44e4f5b4b12e0ad2bca73e79eb0ac0']]
}
let zh=(new URL(location.href).searchParams.get('lang')||document.documentElement.lang).startsWith('zh')
let draft=null
let wallet=null,items=[],total=0,limit=24,filter=0,busy=false,view=0,load=0,clockOffset=0
const t=(cn,en)=>zh?cn:en
const time=()=>Math.floor(Date.now()/1000)+clockOffset
const date=v=>new Date(Number(v)*1000).toLocaleString(zh?'zh-CN':'en-US',{dateStyle:'medium',timeStyle:'short'})
const short=v=>v.slice(0,5)+'…'+v.slice(-5)
const price=o=>m.display(o.amount)+' '+t('测试 XLM','test XLM')
const copy=()=>({
 lab:t('任务市场','Task market'),evidence:t('结算规则','How it works'),details:t('链上合约','Contract'),
 headline:t('AI 任务市场','Hire an agent.'),second:t('交付后结算。','Pay on delivery.'),
 intro:t('发布任务并将报酬锁进 Stellar 合约，或接下已有任务。对方提交成果后，由委托方验收付款。','Post work and lock the reward in a Stellar contract. Take a task, deliver the result and get paid when the buyer approves.'),
 explore:t('浏览任务','Browse tasks'),buyer:t('委托方','Buyer'),seller:t('接单方','Provider'),asset:t('合约托管','Escrow'),
 create:t('发布任务','Post a task'),refresh:t('刷新','Refresh'),go:t('查找','Find'),older:t('加载更早的任务','Load older tasks'),
 warning:t('测试网可能重置。所有任务和交付内容公开。请勿提交个人资料、密钥、机密或含访问凭证的链接。','Testnet can reset. Task terms and deliveries are public. Keep personal information, secrets and private links off-chain.'),
 top:t('回到顶部 ↑','Back to top ↑')
})
function node(tag,text,css,parent=body) {
 const el=document.createElement(tag)
 if(text!=null) el.textContent=text
 if(css) el.className=css
 parent.append(el)
 return el
}
const p=(txt,css)=>node('p',txt,css)
function button(label,action,css='secondary',parent=controls) {
 const el=node('button',label,css,parent)
 el.type='button'; el.onclick=action
 return el
}
function link(label,url,parent=body) {
 const a=node('a',label+' ↗','link',parent)
 a.href=url; a.target='_blank'; a.rel='noopener noreferrer'
 return a
}
function receipt(action,hash,parent=$('receipt')) {
 if(!/^[a-f0-9]{64}$/.test(hash))return
 const line=node('div',null,'',parent)
 link(action+' · '+short(hash),'https://horizon-testnet.stellar.org/transactions/'+hash,line)
}
function label(action) {
 return ({post:t('发布并托管','Post & fund'),take:t('接下任务','Accept task'),deliver:t('提交成果','Submit work'),
 approve:t('验收并付款','Approve & pay'),dispute:t('提出异议','Raise issue'),claim:t('领取报酬','Claim reward'),
 refund:t('撤单并退款','Reclaim funds'),concede:t('放弃报酬并退款','Return funds to buyer')})[action]
}
function status(o) {
 if(o.state<2&&o.due<=time())return t('已到期','Expired')
 if(o.state===0&&o.worker)return t('指定邀请','Invited')
 return [t('待接单','Open'),t('进行中','In progress'),t('待验收','In review'),t('已付款','Paid'),t('已退款','Refunded'),t('有异议','Disputed')][o.state]
}
function render(){
 const c=copy()
 document.documentElement.lang=zh?'zh-CN':'en'
 document.querySelectorAll('[data-i]').forEach(el=>el.textContent=c[el.dataset.i])
 $('scope').textContent=t('使用 Stellar 测试钱包和测试币。支持公开发单和指定接单方。','Use a Stellar Testnet wallet and test XLM. Post publicly or invite a specific wallet.')
 $('lang').textContent=t('EN','中文')
 $('wallet').textContent=wallet?short(wallet.who):t('连接钱包','Connect wallet')
 $('live').textContent=c.create+'  ↗'
 $('connected').hidden=!wallet
 $('identity').textContent=wallet?t('当前钱包','Your wallet')+' · '+wallet.balance+' test XLM':''
 $('account').textContent=wallet?.who||''
 $('search').placeholder=t('搜索任务或输入 #编号','Search tasks or enter #ID')
 $('network').href=$('address').href=base+'contract/'+m.contractId
 $('address').textContent=m.contractId+' ↗'
 $('github').replaceChildren()
 link(t('合约源码','Contract source'),'https://github.com/0xWayneZhang/a2afair-stellar/blob/main/contract.rs',$('github'))
 link(t('运行自动接单 Agent','Run a provider agent'),'https://github.com/0xWayneZhang/a2afair-stellar#run-an-automated-provider',$('github'))
 $('guide').replaceChildren()
 ;[
 [t('锁定报酬','Fund the order'),t('公开任务由首个合格钱包接单。指定邀请仅允许该地址接单。接单前可撤单，逾期无交付可手动退款。','The first eligible wallet can accept an open task. Invite one address to restrict access. Cancel before acceptance or reclaim after a missed deadline.')],
 [t('交付与验收','Review the work'),t('接单方在截止前提交一次成果。委托方可立即付款，或在交付后 24 小时内提出异议。无异议到期后接单方可主动领取。','Submit once before the deadline. The buyer can pay immediately or raise an issue within 24 hours of delivery. After that, the provider can claim unchallenged rewards.')],
 [t('协商处理异议','Resolve an issue'),t('异议会暂停领取。双方自行协商后，由买方付款或接单方同意退款。没有平台仲裁，若双方僵持，报酬可能一直锁定。','An issue freezes the claim. Resolve it directly. The buyer can pay or the provider can return the funds. Without agreement, funds can stay locked indefinitely. There is no arbitrator.')]
 ].forEach(([title,text],i)=>{const a=node('article',null,'',$('guide'));node('span','0'+(i+1),'micro mint',a);node('h3',title,'',a);node('p',text,'',a)})
 board()
}
function board(){
 $('filters').replaceChildren()
 ;[t('全部','All'),t('可接单','Open'),t('我发布的','Buying'),t('我承接的','Providing')].forEach((f,i)=>{
  const b=button(f,()=>{if(i>1&&!wallet)return connect(()=>{filter=i;board()});filter=i;board()},'', $('filters'))
  b.setAttribute('aria-pressed',String(i===filter))
 })
 const q=$('search').value.trim().toLowerCase(),container=$('board')
 container.replaceChildren()
 const visible=items.filter(o=>[true,o.state===0&&o.due>time()&&(!o.worker||o.worker===wallet?.who)&&o.buyer!==wallet?.who,o.buyer===wallet?.who,!!wallet&&o.worker===wallet.who][filter]&&
   (!q||'#'+o.id===q||(o.title+' '+o.brief).toLowerCase().includes(q)))
 visible.sort((a,b)=>Number([3,4].includes(a.state))-Number([3,4].includes(b.state))||Number(b.state===3)-Number(a.state===3))
 for(const o of visible){
  const el=button(null,()=>openOrder(o.id),'card',container)
  const top=node('span',null,'cardHead',el)
  node('span','#'+o.id+'  /  '+short(o.buyer),'',top)
  node('span',status(o),'tag'+(o.state===0&&o.due>time()?' open':''),top)
  node('strong',o.title,'',el)
  node('span',o.brief,'snippet',el)
  const end=node('span',null,'cardEnd',el)
  node('b',price(o),'',end)
  node('span',o.state<2?date(o.due)+' →':t('查看订单 →','View order →'),'',end)
 }
 if(!visible.length){
  const box=node('div',t('当前列表暂无匹配任务。','No matching tasks in this list.'),'empty',container)
  button(copy().create,newOrder,'secondary',box)
 }
 $('older').hidden=limit>=total
}
async function refresh(){
 const n=++load
 $('state').textContent=t('正在读取合约…','Reading the contract…')
 try{
  const [last,count]=await Promise.all([m.rpc.getLatestLedger(),m.read(0).catch(e=>{if(e.code===404)return 0;throw e})])
  const rows=[]
  for(let start=count;start>Math.max(0,count-limit);start-=24){
   rows.push(...await m.list(Array.from({length:Math.min(24,start-Math.max(0,count-limit))},(_,i)=>start-i)))
  }
  if(n!==load)return
  clockOffset=Number(last.closeTime)-Math.floor(Date.now()/1000)
  total=count;items=rows
  $('state').textContent=t('已读取 ','Loaded ')+items.length+' / '+total+' · '+t('账本 ','Ledger ')+last.sequence
  board()
 }catch{
  if(n===load)$('state').textContent=t('无法同步，请刷新重试。已有数据可能过期。','Sync failed. Refresh to retry. Existing data may be stale.')
 }
}
function show(title){
 view++;busy=false
 $('heading').textContent=title
 for(const el of [body,controls,$('progress'),$('receipt')])el.replaceChildren()
 $('progress').dataset.error='false'
 $('close').disabled=false
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
function lock(v){
 busy=v
 dialog.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=v)
}
function note(text,error=false){
 $('progress').textContent=text;$('progress').dataset.error=String(error)
 $('progress').scrollIntoView({block:'nearest'})
}
function fail(e){
 const errors={
  network:t('请将钱包切换到 Stellar Testnet。','Switch your wallet to Stellar Testnet.'),
  account:t('钱包地址有变化，请重新连接。','Account changed. Reconnect your wallet.'),
  provider:t('请填写另一方有效的 Stellar G 地址，或留空。','Use another valid Stellar G address or leave it blank.'),
  refused:t('已取消或尚未授权。','Request declined or not authorized.'),
  amount:t('请输入大于零且不超过 1000 的金额，最多 7 位小数。','Enter a positive amount up to 1,000 with at most seven decimal places.'),
  length:t('请填写必填项并检查字节上限。','Complete all required fields and check the byte limits.'),
  unsafe:t('请移除密钥或不可见控制字符。','Remove secret keys or direction controls.'),
  changed:t('交易内容已变化，已拒绝提交。','Transaction changed. Submission blocked.'),
  signature:t('签名验证失败。','Signature verification failed.'),
  fee:t('预估费用过高，已停止。','Fee exceeds the safety limit.'),
  pending:t('确认超时，请先核对交易，再决定是否重试。','Confirmation timed out. Check the transaction before retrying.'),
  extension:t('未检测到钱包。请安装并解锁扩展，再刷新页面。','Wallet unavailable. Install or unlock the extension and reload.'),
  funds:t('请先为该测试网账户领取测试币。','Fund this Testnet account first.')
 }
 note(errors[e.message]||t('操作未确认。请检查交易记录、余额及订单状态后重试。','Action unconfirmed. Check transaction history, balance and order status before retrying.'),true)
}
function timeout(promise,ms,reason){
 let timer
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(reason)),ms)})]).finally(()=>clearTimeout(timer))
}
async function balance(w){
 const r=await fetch('https://horizon-testnet.stellar.org/accounts/'+w.who,{signal:AbortSignal.timeout(12000)})
 if(r.status===404){w.balance='0';return}
 if(!r.ok)throw Error('offline')
 const a=await r.json()
 if(a.account_id!==w.who)throw Error('account')
 w.balance=a.balances.find(x=>x.asset_type==='native')?.balance||'0'
}
function connect(next){
 show(t('Stellar 钱包','Stellar wallet'))
 p(t('在电脑上使用 Varial（原 Freighter），解锁后切换到 Testnet。连接只读取公开地址。每笔操作需单独签名。','Use Varial (formerly Freighter) on desktop. Unlock it and select Testnet. Connecting shares your public address. Each transaction requires separate approval.'))
 link(t('钱包安装指南','Wallet setup guide'),docs)
 if(wallet){
  const w=wallet
  p(w.who,'box walletId');p(w.balance+' test XLM','price');p(t('领取测试币会向 Stellar Friendbot 发送以上地址。','Requesting test XLM sends this public address to Stellar Friendbot.'))
  button(t('领取测试币','Get test XLM'),async()=>{
    lock(true);note(t('正在请求测试币…','Requesting test XLM…'))
    try{
     await timeout(m.session(w),10000,'account')
     const r=await fetch('https://friendbot.stellar.org/?addr='+w.who,{signal:AbortSignal.timeout(45000)})
     if(!r.ok)throw Error('funds')
     await balance(w);render();lock(false);connect(next)
    }catch{lock(false);note(t('Friendbot 暂不可用或账户已有测试币。','Friendbot unavailable or account already funded.'),true)}
  })
  button(t('断开','Disconnect'),async()=>{
   wallet=null;draft=null;filter=0;dialog.close();render()
   try{await w.api.disconnect()}catch{}
  })
  if(next&&Number(w.balance)>0)button(t('继续','Continue'),next,'primary')
 }else{
  button(t('连接 Varial','Connect Varial'),async()=>{
   const api=globalThis.freighterApi
   lock(true);note(t('请在钱包中授权。','Approve access in the extension.'))
   try{
    if(!api||!(await timeout(api.isConnected(),4500,'extension')).isConnected)throw Error('extension')
    const a=await timeout(api.requestAccess(),90000,'refused')
    if(!a.address||a.error)throw Error('refused')
    const w={who:a.address,api:{
     getAddress:()=>timeout(api.getAddress(),10000,'account'),
     getNetworkDetails:()=>timeout(api.getNetworkDetails(),10000,'network'),
     signTransaction:(...args)=>timeout(api.signTransaction(...args),100000,'refused'),
     disconnect:()=>api.disconnect()
    }}
    await timeout(m.session(w),10000,'network')
    await balance(w);wallet=w;render();lock(false)
    if(Number(w.balance)===0)return connect(next)
    if(next)next();else dialog.close()
   }catch(e){lock(false);fail(e)}
  },'primary')
  button(t('仅浏览','Browse only'),()=>{dialog.close();$('market').scrollIntoView()})
 }
}
function field(title,hint,area=false){
 const wrap=node('label',title)
 const input=node(area?'textarea':'input',null,'',wrap)
 input.placeholder=hint;input.autocomplete='off'
 return input
}
function newOrder(){
 show(copy().create)
 const title=field(t('标题 · 最多 120 字节','Task title · 120 bytes'),t('例如，核对三张发票','e.g. Reconcile three invoices'))
 const brief=field(t('交付要求 · 最多 1024 字节','Acceptance criteria · 1,024 bytes'),t('列出输入、输出格式和验收标准','Describe inputs, expected output and how you will review it'),true)
 const amount=field(t('报酬 · 测试 XLM','Reward · test XLM'),'0.0000001 – 1,000')
 amount.inputMode='decimal'
 const due=node('select',null,'',node('label',t('交付期限，从确认发布时开始','Delivery window from confirmation')))
 for(const [v,name] of [[900,t('15 分钟','15 minutes')],[3600,t('1 小时','1 hour')],[86400,t('1 天','1 day')],[259200,t('3 天','3 days')],[604800,t('7 天','7 days')]]){
  const option=node('option',name,'',due);option.value=v
 }
 due.value='86400'
 const worker=field(t('指定接单钱包 · 可选','Invite a provider · optional'),t('G 地址，留空允许公开接单','G address or leave blank for open work'))
 p(copy().warning)
 p(t('接单后不能随意撤单。交付后有 24 小时提出异议。争议僵持可能锁定资金。','After acceptance you can reclaim only if delivery is late. You have 24 hours to challenge delivery. Unresolved issues can lock funds indefinitely.'))
 p(t('使用「发票计算模板」可发布给支持该格式的 Agent。只填写可公开的金额。','Use the invoice template to post a task for an agent that supports it. Include public amounts only.'))
 const fields=[title,brief,amount,due,worker]
 if(draft)fields.forEach((el,i)=>el.value=draft[i])
 fields.forEach(el=>el.oninput=()=>{draft=fields.map(f=>f.value)})
 const review=()=>{
  const data={title:title.value.trim(),brief:brief.value.trim(),amount:amount.value.trim(),worker:worker.value.trim(),due:time()+Number(due.value)}
  if (/invoice\.sum\.v1/.test(data.brief) && !invoiceResult(data.brief)) {
   return note(t('发票模板格式无效。请输入 1 至 32 个非负金额字符串，最多两位小数。','Invalid invoice template. Enter 1 to 32 nonnegative amount strings with up to two decimal places.'),true)
  }
  if(!wallet){
   draft=fields.map(f=>f.value)
   connect(newOrder)
   return
  }
  try{m.call(wallet.who,'post',data)}catch(e){return fail(e)}
  execute('post',data)
 }
 button(wallet?label('post'):t('连接钱包以发布','Connect to post'),review,'primary')
 button(t('发票计算模板','Invoice task template'),()=>{
   if (brief.value.trim() && !invoiceResult(brief.value)) {
    return note(t('已有交付要求。清空该字段后可填入发票模板。','Clear the existing acceptance criteria to insert the invoice template.'),true)
   }
   if (!title.value) title.value=t('核对发票金额','Reconcile invoice amounts')
   if (!brief.value.trim()) brief.value=JSON.stringify({type:'invoice.sum.v1',amounts:['17.35','25.80','31.12']},null,2)
   if (!amount.value) amount.value='3'
   draft=fields.map(f=>f.value)
   note(t('可在 amounts 中修改金额。请向运行该 Agent 的指定钱包发单。','Edit the amounts array. Invite the wallet running the provider agent.'))
   brief.focus()
 })
}
async function execute(action,data){
 if(busy||!wallet)return
 const w=wallet
 lock(true);note(t('正在模拟合约调用…','Simulating the contract call…'))
 let sent=false
 try{
  const result=await m.transact(w,action,data,(stage,value)=>{
   if(stage==='signing')return new Promise((resolve,reject)=>{
    const review=node('div',null,'box')
    node('b',label(action)+' · '+(action==='post'?data.amount+' test XLM':'#'+data.id),'',review)
    node('p',t('网络费用上限 ','Network fee limit ')+value+' test XLM','',review)
    if(action==='post')node('p',t('截止时间 ','Due ')+date(data.due)+' · '+(data.worker||t('任何钱包可接单','Open to all')),'',review)
    node('p',t('签名账户 ','Signing account ')+w.who,'walletId',review)
    node('p',t('合约 ','Contract ')+m.contractId,'walletId',review)
    note(t('核对金额、费用和钱包地址。','Review the amount, network fee and wallet address.'))
    const done=ok=>{
     clearTimeout(timer);review.remove()
     if(ok){note(t('请在钱包中确认。','Confirm in your wallet.'));resolve()}
     else reject(Error('refused'))
    }
    const timer=setTimeout(()=>done(false),60000)
    const row=node('div',null,'buttons',review)
    button(t('打开钱包签名','Review in wallet'),()=>done(true),'primary',row)
    button(t('取消','Cancel'),()=>done(false),'secondary',row)
    review.scrollIntoView({block:'nearest'})
   })
   if(stage==='sending'){
    sent=true;receipt(action,value)
    note(t('正在等待账本确认，请勿重复提交。','Waiting for ledger confirmation. Do not submit twice.'))
   }
  })
  if(action==='post')draft=null
  try{localStorage.setItem('a2a:'+m.contractId+':'+result.id+':'+action,result.hash)}catch{}
  show(t('已上链','Confirmed on Stellar'))
  p('#'+result.id+' · '+label(action)+' · '+t('账本 ','Ledger ')+result.ledger,'box')
  receipt(action,result.hash)
  button(t('查看任务','View task'),()=>openOrder(result.id),'primary')
  share(result.id)
  refresh()
  balance(w).then(render).catch(()=>{})
 }catch(e){
  lock(false);fail(e)
  if(sent||e.message==='pending'){
   controls.replaceChildren()
   button(copy().refresh,()=>{dialog.close();refresh()})
  }
 }
}
function share(id){
 button(t('复制任务链接','Copy task link'),async()=>{
  const url=new URL(location.href)
  url.search='';url.hash='task-'+id
  try{await navigator.clipboard.writeText(url.href);note(t('已复制，可发给另一方。','Link copied. Send it to the other party.'))}
  catch{note(url.href)}
 })
}
async function openOrder(id){
 if(busy)return
 show(t('任务 ','Task ')+'#'+id)
 const current=view
 history.replaceState(null,'','#task-'+id)
 note(t('正在读取最新状态…','Reading the latest state…'))
 try{
  const [o,last]=await Promise.all([m.read(id),m.rpc.getLatestLedger()])
  if(current!==view||!dialog.open)return
  clockOffset=Number(last.closeTime)-Math.floor(Date.now()/1000)
  note('')
  $('heading').textContent='#'+id+' · '+o.title
  p(price(o),'price')
  p(status(o)+'  /  '+t('交付期限 ','Due ')+date(o.due))
  p(o.brief,'box')
  p(t('委托方','Buyer'));p(o.buyer,'walletId')
  p(t('接单方','Provider'));p(o.worker||t('公开接单','Open to all'),'walletId')
  const expectedInvoice=invoiceResult(o.brief)
  if(expectedInvoice) p(t('任务类型 · 发票金额求和','Task type · Invoice total'))
  if(o.delivery){
   p(t('交付内容','Delivery'));p(o.delivery,'box')
   if(expectedInvoice) {
    let delivered
    try {delivered=JSON.parse(o.delivery)}catch{}
    const expected=JSON.parse(expectedInvoice)
    const match=delivered?.type===expected.type && delivered.total===expected.total &&
      JSON.stringify(delivered.amounts)===JSON.stringify(expected.amounts)
    p(match?t('自动核对 · 金额明细与总计一致','Invoice check · amounts and total match')
      :t('自动核对 · 交付与发票模板不一致','Invoice check · delivery differs from the template'))
   }
   if(o.state===2)p(t('异议期截止 ','Review ends ')+date(o.review_end))
  }
  if(o.concern){p(t('异议原因','Issue'));p(o.concern,'box')}
  const historyMap=new Map(receipts[id]||[])
  try{for(const a of ['post','take','deliver','approve','dispute','claim','refund','concede']){
   const value=localStorage.getItem('a2a:'+m.contractId+':'+id+':'+a)
   if(value)historyMap.set(a,value)
  }}catch{}
  if(historyMap.size){
   const d=node('details');node('summary',t('已知交易记录','Available receipts'),'',d)
   for(const [a,h] of historyMap)receipt(label(a),h,d)
  }
  const actions=m.actions(o,wallet?.who,time())
  if(o.state<2)p(t('截止前只能交付一次。提交后买方有 24 小时提出异议。','Submit once before the deadline. The buyer then has 24 hours to raise an issue.'))
  if(o.state===2)p(t('无异议到期后，接单方可领取报酬。','After the review window, the provider can claim if no issue was raised.'))
  if(o.state===5||actions.includes('dispute'))p(t('提出异议将冻结报酬，直至委托方付款或接单方同意退款。无平台仲裁。','An issue freezes the reward until the buyer pays or the provider refunds. There is no arbitrator.'))
  if(!wallet&&![3,4].includes(o.state))button(t('连接钱包','Connect wallet'),()=>connect(()=>openOrder(id)),'primary')
  if(wallet&&!actions.length&&![3,4].includes(o.state))p(t('当前钱包暂时没有可执行的操作。','No action is available to this wallet right now.'))
  for(const [i,a] of actions.entries()){
   const text=a==='deliver'||a==='dispute'
   button(label(a),()=>{
    if(!text)return execute(a,{id})
    controls.replaceChildren()
    const input=field(label(a)+' · '+(a==='deliver'?1536:512)+' bytes',t('使用公开文本，不要填写敏感信息。','Public text only. Keep secrets off-chain.'),true)
    p(copy().warning)
    button(label(a),()=>execute(a,{id,text:input.value}),'primary')
    button(t('返回','Back'),()=>openOrder(id))
    input.focus()
   },i?'secondary':'primary')
  }
  share(id)
  button(t('导出订单','Export order'),()=>{
   const blob=new Blob([JSON.stringify({network:m.networkPassphrase,contract:m.contractId,ledger:last.sequence,order:o,knownReceipts:Object.fromEntries(historyMap)},(_,v)=>typeof v==='bigint'?v.toString():v,2)],{type:'application/json'})
   const url=URL.createObjectURL(blob),a=document.createElement('a')
   a.href=url;a.download='a2afair-stellar-'+id+'.json';a.click()
   setTimeout(()=>URL.revokeObjectURL(url),3000)
  })
  button(copy().refresh,()=>openOrder(id))
 }catch{
  if(current===view)note(t('读取失败。请确认任务编号并稍后重试。','Could not read this task. Check the ID and retry.'),true)
 }
}
$('wallet').onclick=()=>connect()
$('live').onclick=$('post').onclick=newOrder
$('refresh').onclick=refresh
$('older').onclick=()=>{limit+=24;refresh()}
$('lang').onclick=()=>{zh=!zh;render()}
$('motion').onclick=()=>{
 const paused=document.querySelector('figure').classList.toggle('paused')
 $('motion').textContent=paused?'▶':'Ⅱ'
 $('motion').ariaLabel=paused?'Play animation':'Pause animation'
}
$('close').onclick=()=>dialog.close()
dialog.oncancel=e=>{if(busy)e.preventDefault()}
dialog.onclose=()=>{view++;if(location.hash.startsWith('#task-'))history.replaceState(null,'','#market')}
$('search').oninput=board
$('lookup').onsubmit=e=>{
 e.preventDefault()
 const q=$('search').value.trim()
 if(/^#?[1-9]\d{0,9}$/.test(q)&&Number(q.replace('#',''))<=4294967295)openOrder(Number(q.replace('#','')))
 else board()
}
function route(){
 const match=location.hash.match(/^#task-([1-9]\d{0,9})$/)
 if(match&&Number(match[1])<=4294967295)openOrder(Number(match[1]))
}
window.addEventListener('hashchange',route)
render();refresh();route()
setInterval(()=>{if(!document.hidden&&!busy&&!dialog.open)refresh()},45000)
})()
