import {invoiceResult} from './invoice-task.js'

// A dedicated Testnet key signs only when the market client requests it.
export function testnetWallet(sdk, key) {
  const who = key.publicKey()
  const network = sdk.Networks.TESTNET
  return {who, api: {
    getAddress: async () => ({address: who}),
    getNetworkDetails: async () => ({networkPassphrase: network}),
    async signTransaction(envelope, {address, networkPassphrase}) {
      if (address !== who || networkPassphrase !== network) throw Error('Unexpected signing request')
      const tx = sdk.TransactionBuilder.fromXDR(envelope, network)
      if (tx.source !== who) throw Error('Unexpected transaction source')
      tx.sign(key)
      return {signedTxXdr: tx.toXDR(), signerAddress: who}
    }
  }}
}

export function createProvider(market, wallet, policy, report = () => {}) {
  const {buyer, allowPublic = false, orderId, minReward, maxFee, maxFees} = policy
  if (!market.valid(buyer) || buyer === wallet.who) throw Error('Specify a separate buyer G address')
  let remaining = maxFees
  let nextAttempt = 0
  let activeId = orderId
  let running = false

  function supported(order, now) {
    if (order.buyer !== buyer || order.amount < minReward || !Number.isSafeInteger(now) ||
        Number(order.due) - now < 120 || (order.worker ? order.worker !== wallet.who : !allowPublic)) return null
    return invoiceResult(order.brief)
  }

  async function send(action, data, reserve = 0n) {
    let fee = 0n
    return market.transact(wallet, action, data, (stage, value) => {
      if (stage === 'signing') {
        fee = market.amount(value)
        if (fee > maxFee || fee + reserve > remaining) throw Error('Provider fee limit exceeded')
      }
      if (stage === 'sending') {
        remaining -= fee
        // A transport failure does not prove rejection. Wait past the 180-second
        // envelope validity window before signing a replacement.
        nextAttempt = Date.now() + 185_000
        report({stage: 'submission_started', action, id: data.id, hash: value})
      }
    }).then(receipt => {
      nextAttempt = 0
      report({stage: 'confirmed', ...receipt})
      return receipt
    })
  }

  async function tick() {
    if (running || Date.now() < nextAttempt) return {status: 'waiting'}
    running = true
    try {
      return await work()
    } finally {
      running = false
    }
  }

  async function work() {
    const now = Number((await market.rpc.getLatestLedger()).closeTime)
    let candidates
    if (activeId) {
      candidates = await market.list([activeId])
      if (!candidates.length) return {status: 'idle'}
      if (candidates[0].state >= 2) {
        if (orderId) return {status: 'complete', id: activeId}
        activeId = undefined
        return {status: 'idle'}
      }
    } else {
      const count = await market.read(0).catch(error => {
        if (error.code === 404) return 0
        throw error
      })
      candidates = []
      for (let end = count; end > Math.max(0, count - 48); end -= 24) {
        const length = Math.min(24, end - Math.max(0, count - 48))
        candidates.push(...await market.list(Array.from({length}, (_, i) => end - i)))
      }
    }

    // Resume any accepted work before looking for new orders.
    candidates.sort((a, b) => b.state - a.state || Number(a.due) - Number(b.due))
    for (const order of candidates) {
      if (order.state !== 0 && order.state !== 1) continue
      const result = supported(order, now)
      if (!result || (order.state === 1 && order.worker !== wallet.who)) continue
      market.call(wallet.who, 'deliver', {id: order.id, text: result})
      if (order.state === 0 && remaining < 2n * maxFee) return {status: 'budget'}
      if (order.state === 1 && remaining < maxFee) return {status: 'budget'}
      activeId = order.id
      if (order.state === 0) {
        await send('take', {id: order.id}, maxFee)
        const taken = await market.read(order.id)
        if (taken.state !== 1 || taken.worker !== wallet.who || taken.brief !== order.brief) {
          throw Error('Accepted order could not be verified')
        }
      }
      await send('deliver', {id: order.id, text: result})
      activeId = orderId
      return {status: 'delivered', id: order.id}
    }
    if (!orderId) activeId = undefined
    return {status: 'idle'}
  }
  return {tick}
}
