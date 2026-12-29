const records=/*records*/null
const engine=createEngine(globalThis.StellarSdk)
const $=id=>document.getElementById(id)
const query=new URLSearchParams(location.search)
let zh=(query.get('lang')||document.documentElement.lang).startsWith('zh')
let mode=query.get('path')==='refund'?'refund':'release'
let running=false,checking=false,paused=matchMedia('(prefers-reduced-motion: reduce)').matches
const fresh={},verified=new WeakSet()
const current=()=>fresh[mode]||records[mode]
const diagram=document.querySelector('figure')
const t=(cn,en)=>zh?cn:en
const copy={
 lab:['结算演示','Settlement lab'],evidence:['交易回执','Ledger receipts'],details:['账户与领取条件','Accounts & claim rules'],
 headline:['两个 Agent，','Two agents.'],second:['一笔公平交易。','One fair payout.'],
 intro:['委托方先锁定报酬，接单方再核对发票。双方签字后即可放款。若到期仍未支付，委托方可以主动取回。','Reserve payment before work begins. Both agents sign to release it. If time runs out, the buyer can reclaim the unspent reward.'],
 explore:['查看结算过程','Explore settlement'],live:['运行测试网交易','Run on Testnet'],
 scope:['模拟双方身份 · 无需连接钱包 · 仅用测试币','Simulated agents · No wallet needed · Test funds only'],
 buyer:['委托方','Buyer'],seller:['接单方','Provider'],asset:['测试 XLM','test XLM'],
 release:['双签放款','Joint release'],refund:['到期取回','Timeout refund'],
 task:['发票核对','Invoice check'],flow:['结算路径','Settlement path'],
 manual:['期限结束后，只有委托方能领取。仍需主动提交交易。','Only the buyer can claim after expiry. A transaction is still required.'],
 download:['导出回执 ↓','Export JSON ↓'],verify:['在线核验 3 笔交易','Verify 3 on Horizon'],
 original:['查看原始示例','Show sample'],
 disclaimer:['此示例使用 Stellar 原生条件余额。一个程序模拟双方，客户端核验交付，网络执行签名和期限条件。双方未达成一致时，接单方没有仲裁保障。测试账户密钥不会保存。','One program simulates both agents. The client checks delivery. Stellar enforces signer thresholds and claim windows. If the buyer withholds approval, the provider has no arbitration here. Temporary keys are never saved.'],
 top:['返回顶部 ↑','Back to top ↑'],
 consent:['本次操作将创建临时测试账户，向 Friendbot 申请测试币，并向 Stellar 测试网提交三笔公开交易。不会使用个人钱包或真实资产。请保持页面打开。','This creates temporary accounts, requests test funds from Friendbot and submits three public transactions to Stellar Testnet. No personal wallet or real funds are used. Keep this page open.'],
 start:['确认运行','Confirm run'],close:['关闭','Close']
}
const formatTime=value=>new Date(value*1000).toISOString().replace('T',' ').replace('.000Z',' UTC')
function delivery(){
 return {items:['a','b','c'].map(k=>$(k).valueAsNumber),total:$('sum').valueAsNumber}
}
function show(element,message,error=false){
 element.textContent=message
 element.dataset.error=String(error)
}
function actions(){
 for(const id of ['release','refund','lang','verify','live','original']) $(id).disabled=running||checking
 $('start').disabled=running
 $('close').disabled=running
}
function check(){
 const d=delivery()
 let ok=true
 try{engine.approve(records.release.terms,d)}catch{ok=false}
 const reason=d.total!==73?t('合计有误，拒绝签名。','Wrong total. Signing blocked.'):t('合计正确，明细有误。拒绝签名。','Right total, wrong items. Signing blocked.')
 show($('answer'),ok?t('✓ 明细与合计均符合条款','✓ All entries and total match'):reason,!ok)
 $('alter').textContent=ok?t('试试错误明细','Try a mismatch'):t('恢复示例','Reset values')
 return ok
}
function motion(){
 diagram.classList.toggle('paused',paused)
 $('motion').textContent=paused?'▶':'Ⅱ'
 $('motion').setAttribute('aria-label',paused?t('播放动画','Play animation'):t('暂停动画','Pause animation'))
}
function render(){
 document.documentElement.lang=zh?'zh-CN':'en'
 document.title=t('A2AFair · Stellar 双签结算','A2AFair · Agent settlement on Stellar')
 $('lang').textContent=zh?'EN':'中文'
 if($('home').dataset.site) $('home').href=zh?'/product':'/product?lang=en'
 for(const el of document.querySelectorAll('[data-i]')) el.textContent=t(...copy[el.dataset.i])
 const p=current(),r=mode==='release',terms=p.terms
 for(const k of ['release','refund']) $(k).setAttribute('aria-pressed',k===mode)
 $('scenario').textContent=r?t('三张发票，金额是否一致？','Do all three invoices match?'):t('错过放款期限后，谁能领取？','Who can claim after expiry?')
 $('explain').textContent=r?t('原始明细为 17、25、31。试着保持合计不变，改动两项。','Expected entries are 17, 25 and 31. Try changing two entries while keeping the same total.'):t('这笔独立任务没有获得双方签名，联合账户的领取期限为','In this separate run, the agents did not co-sign before the joint claim window closed.')
 $('check').hidden=!r
 $('expiry').hidden=r
 $('deadline').textContent=formatTime(terms.deadline)
 check()
 const steps=[
  [t('配置联合账户','Create a joint account'),t('双方各持 1 票，签名门槛为 2。','Each agent has weight 1. The threshold is 2.')],
  [t('锁定 3 枚测试 XLM','Reserve 3 test XLM'),t('到期前仅联合账户有权领取。','Only the joint account can claim before expiry.')],
  r?[t('双方签名，一笔支付','Co-sign and pay'),t('领取和付款在同一笔交易内完成。','Claim and payment settle in one transaction.')]:
    [t('委托方到期取回','Buyer reclaims after expiry'),t('联合领取窗口关闭，委托方单独签名。','The joint claim expires. The buyer signs alone.')]
 ]
 $('steps').replaceChildren()
 $('rows').replaceChildren()
 steps.forEach(([title,desc],i)=>{
   const li=document.createElement('li'),b=document.createElement('b'),note=document.createElement('p')
   b.textContent=title;note.textContent=desc;li.append(b,note);$('steps').append(li)
   const {hash,ledger}=p.receipts[i]
   const row=document.createElement('div'),num=document.createElement('span'),link=document.createElement('a')
   row.className='row';num.textContent='#'+ledger
   link.href=engine.horizon+'/transactions/'+hash;link.target='_blank';link.rel='noopener noreferrer'
   link.textContent=hash.slice(0,10)+'…'+hash.slice(-8)+' ↗';link.title=hash
   row.append(b.cloneNode(true),num,link);$('rows').append(row)
 })
 $('source').textContent=(fresh[mode]?t('本次运行','Your run'):t('历史示例','Recorded example'))+' · '+t(...copy[mode])+' · '+t('修改发票不会改写下列交易','Editing invoices does not change these receipts')
 $('original').hidden=!fresh[mode]
 const fields=[[t(...copy.buyer),terms.buyer],[t(...copy.seller),terms.provider],[t('联合账户 · 2/2','Joint account · 2/2'),terms.joint],[t('联合领取截止','Joint claim deadline'),formatTime(terms.deadline)],[t('条件余额编号','Claimable balance ID'),p.balanceId]]
 $('addresses').replaceChildren()
 for(const [name,value] of fields){
  const dt=document.createElement('dt'),dd=document.createElement('dd')
  dt.textContent=name;dd.textContent=value;$('addresses').append(dt,dd)
 }
 diagram.classList.toggle('refunded',!r)
 diagram.classList.toggle('paid',verified.has(p)||!!fresh[mode])
 motion()
 actions()
 try{
   engine.checkProof(p)
   show($('status'),verified.has(p)?t('✓ 3/3 笔交易与 Horizon 一致','✓ 3/3 transactions matched Horizon'):t('✓ 本地签名与条款通过，尚未联网核验。','✓ Signatures and terms checked locally. Network confirmation pending.'))
 }catch{
   show($('status'),t('本地记录校验失败。','Local evidence check failed.'),true)
   $('live').disabled=$('verify').disabled=true
 }
}
$('motion').onclick=()=>{paused=!paused;motion()}
$('lang').onclick=()=>{zh=!zh;render()}
for(const id of ['a','b','c','sum']) $(id).oninput=check
$('alter').onclick=()=>{
 const bad=check()
 ;[17,bad?26:25,bad?30:31,73].forEach((n,i)=>{$(['a','b','c','sum'][i]).value=n})
 check()
}
for(const k of ['release','refund']) $(k).onclick=()=>{mode=k;render()}
$('original').onclick=()=>{delete fresh[mode];render()}
$('download').onclick=()=>{
 const p=current(),a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}))
 a.download='a2afair-'+mode+'-'+p.receipts[2].hash.slice(0,12)+'.json'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
$('verify').onclick=async()=>{
 const p=current()
 verified.delete(p)
 checking=true;actions()
 show($('status'),t('正在核对三个账本记录…','Comparing all three Horizon records…'))
 try{
  await engine.verify(p,true)
  verified.add(p)
  render()
 }catch(error){
  diagram.classList.remove('paid')
  show($('status'),t('未通过在线核验。请检查网络和测试网历史记录。','Online verification incomplete. Check connectivity and testnet history.')+' '+error.message,true)
 }finally{checking=false;actions()}
}
const dialog=$('dialog')
$('live').onclick=()=>{
 if(mode==='release'&&!check()){
  $('lab').scrollIntoView()
  $('a').focus({preventScroll:true})
  return
 }
 $('chosen').textContent=t(...copy[mode])+' · 3 '+t(...copy.asset)
 $('context').textContent=mode==='release'?t('程序会模拟双方签名并向接单方付款。','The demo will co-sign and pay the simulated provider.'):t('本次约需 90 秒。到期后程序代表委托方提交取回交易。','Allow about 90 seconds. The script will submit a buyer claim after expiry.')
 show($('progress'),'')
 dialog.showModal()
}
$('close').onclick=()=>dialog.close()
dialog.oncancel=e=>{if(running)e.preventDefault()}
$('start').onclick=async()=>{
 if(running || (mode==='release'&&!check())) return
 running=true;actions()
 const messages={
  fund:t('正在申请测试币…','Requesting test funds…'),
  setup:t('1/3 · 配置签名权重…','1/3 · Configuring signers…'),
  lock:t('2/3 · 锁定测试币…','2/3 · Reserving funds…'),
  release:t('3/3 · 双签放款…','3/3 · Co-signing payment…'),
  refund:t('3/3 · 主动取回…','3/3 · Claiming expired balance…')
 }
 let timer
 try{
  fresh[mode]=await engine.run(mode,(stage,value)=>{
   clearInterval(timer)
   if(stage==='wait'){
    const tick=()=>show($('progress'),t('等待到期 · ','Waiting for expiry · ')+Math.max(0,value-Math.floor(Date.now()/1000))+'s')
    tick();timer=setInterval(tick,1000)
   }else show($('progress'),stage==='receipt'?value:messages[stage])
  },delivery())
  dialog.close();render();$('receipts').scrollIntoView()
 }catch(error){
  show($('progress'),t('未完成。重试将使用新的测试账户。','Run incomplete. A retry uses new test accounts.')+' '+error.message,true)
 }finally{clearInterval(timer);running=false;actions()}
}
render()
