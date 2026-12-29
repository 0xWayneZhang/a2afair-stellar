import {readFileSync, openSync, closeSync, fstatSync, writeFileSync, constants} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {parseArgs} from 'node:util'
import * as sdk from '@stellar/stellar-sdk'
import {createMarket} from './market.js'
import {createProvider, testnetWallet} from './provider.js'

async function main() {
  const {values: flags} = parseArgs({options: {
    'new-wallet': {type: 'string'}, 'key-file': {type: 'string'}, buyer: {type: 'string'},
    order: {type: 'string'}, watch: {type: 'boolean'}, 'allow-public': {type: 'boolean'},
    'min-reward': {type: 'string', default: '1'}, 'max-fee': {type: 'string', default: '0.1'},
    'fee-budget': {type: 'string', default: '1'}, help: {type: 'boolean'}
  }})
  if (flags.help) {
    console.log(`node agent.js --new-wallet /private/path/worker.key
node agent.js --key-file /private/path/worker.key --buyer G... [--order ID] [--watch]
Optional flags: --allow-public --min-reward 1 --max-fee 0.1 --fee-budget 1
Fees and rewards are in test XLM. Use only a dedicated Testnet key.`)
    return
  }
  if (flags['new-wallet']) {
    const key = sdk.Keypair.random()
    writeFileSync(flags['new-wallet'], key.secret() + '\n', {flag: 'wx', mode: 0o600})
    console.log(key.publicKey())
    return
  }
  if (!flags['key-file'] || !flags.buyer) throw Error('Provide --key-file and --buyer. See --help.')
  const orderId = flags.order === undefined ? undefined : Number(flags.order)
  if (orderId !== undefined && (!/^[1-9]\d{0,9}$/.test(flags.order) || orderId > 4294967295)) {
    throw Error('Invalid --order ID')
  }
  const fd = openSync(flags['key-file'], constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let key
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || (stat.mode & 0o077) || stat.size > 128) {
      throw Error('Use a private regular key file with mode 600')
    }
    const seed = readFileSync(fd, 'utf8').trim()
    if (!sdk.StrKey.isValidEd25519SecretSeed(seed)) throw Error('Invalid Stellar seed file')
    key = sdk.Keypair.fromSecret(seed)
  } finally {
    closeSync(fd)
  }
  const market = createMarket(sdk)
  const wallet = testnetWallet(sdk, key)
  const policy = {
    buyer: flags.buyer,
    orderId,
    allowPublic: flags['allow-public'],
    minReward: market.amount(flags['min-reward']),
    maxFee: market.amount(flags['max-fee']),
    maxFees: market.amount(flags['fee-budget'])
  }
  if (policy.maxFees < 2n * policy.maxFee) throw Error('Fee budget must cover two max-fee transactions')
  const worker = createProvider(market, wallet, policy, event => console.log(JSON.stringify(event)))
  console.log(JSON.stringify({worker: wallet.who, contract: market.contractId, network: 'Stellar Testnet'}))
  do {
    try {
      const result = await worker.tick()
      console.log(JSON.stringify(result))
      if (result.status === 'budget' || (orderId && ['complete', 'delivered'].includes(result.status))) break
    } catch (error) {
      // Only print known, static errors. RPC diagnostics can contain order data.
      console.error(error.message === 'Provider fee limit exceeded'
        ? error.message : 'Order action unconfirmed. Check ledger and submitted hash before retrying.')
      if (!flags.watch) {
        process.exitCode = 1
        break
      }
    }
    if (flags.watch) await wait(12_000)
  } while (flags.watch)
}

main().catch(error => {
  if (error.code?.startsWith('ERR_PARSE_ARGS')) console.error('Invalid arguments. See --help.')
  else console.error((error.code ? `Cannot access key file (${error.code}).` : error.message))
  process.exitCode = 1
})
