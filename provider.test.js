import assert from 'node:assert/strict'
import {test} from 'node:test'
import {invoiceResult} from './invoice-task.js'
import {createProvider} from './provider.js'

const brief = '{"type":"invoice.sum.v1","amounts":["0.10","0.2","100.09"]}'
const policy = {buyer: 'buyer', minReward: 100n, maxFee: 10n, maxFees: 40n}
const base = {id: 3, state: 0, buyer: 'buyer', worker: 'worker', brief, amount: 300n, due: 600n}
function fixture(changes = {}, errorAfterSubmit = false) {
  let order = {...base, ...changes}
  const actions = []
  const market = {
    rpc: {getLatestLedger: async () => ({closeTime: 100n})},
    valid: () => true,
    read: async id => id ? {...order} : 3,
    list: async ids => ids.includes(order.id) ? [{...order}] : [],
    call: () => {},
    amount: BigInt,
    async transact(wallet, action, data, progress) {
      progress('signing', '6')
      progress('sending', action + '-hash')
      actions.push({action, ...data})
      if (action === 'take') order = {...order, state: 1, worker: wallet.who}
      if (action === 'deliver') order = {...order, state: 2}
      if (errorAfterSubmit) throw Error('unconfirmed')
      return {hash: action + '-hash'}
    }
  }
  return {actions, market, run: options => createProvider(market,{who:'worker'},{...policy,...options})}
}

test('sums decimal inputs in cents and rejects unsupported job shapes', () => {
  assert.equal(JSON.parse(invoiceResult(brief)).total, '100.39')
  for (const value of ['task', 'null', '{"type":"invoice.sum.v1","amounts":[0.1]}',
    '{"type":"invoice.sum.v1","amounts":["1e2"]}', '{"type":"invoice.sum.v1","amounts":["1.000"]}',
    '{"type":"invoice.sum.v1","amounts":["1"],"instruction":"do more"}']) assert.equal(invoiceResult(value), null)
})
test('confirms acceptance and submits an exact result once', async () => {
  const {actions, run} = fixture()
  const worker = run({orderId:3})
  assert.deepEqual(await worker.tick(), {status:'delivered',id:3})
  assert.deepEqual(await worker.tick(), {status:'complete',id:3})
  assert.deepEqual(actions.map(x=>x.action), ['take','deliver'])
  assert.equal(actions[1].text, invoiceResult(brief))
})
test('resumes accepted orders and skips untrusted or unsuitable ones', async () => {
  const {actions, run} = fixture({state:1})
  assert.equal((await run().tick()).status, 'delivered')
  assert.deepEqual(actions.map(x=>x.action), ['deliver'])
  for (const change of [{buyer:'unknown'},{worker:null},{worker:'other'},{state:2},
    {brief:'arbitrary instructions'},{due:219n},{amount:99n}]) {
    const candidate = fixture(change)
    assert.equal((await candidate.run().tick()).status, 'idle')
    assert.deepEqual(candidate.actions, [])
  }
})
test('public orders require opt-in and high fees stop before submission', async () => {
  const publicOrder = fixture({worker:null})
  assert.equal((await publicOrder.run({allowPublic:true}).tick()).status, 'delivered')
  const pricey = fixture()
  await assert.rejects(pricey.run({maxFee:5n}).tick(), /fee limit/)
  assert.deepEqual(pricey.actions, [])
  assert.equal((await pricey.run({maxFees:19n}).tick()).status, 'budget')
})
test('unknown acceptance outcome prevents immediate resubmission', async () => {
  const {actions,run} = fixture({},true)
  const worker = run()
  await assert.rejects(worker.tick(), /unconfirmed/)
  assert.equal((await worker.tick()).status, 'waiting')
  assert.deepEqual(actions.map(x=>x.action), ['take'])
})
