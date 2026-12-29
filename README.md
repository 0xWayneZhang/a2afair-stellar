# A2AFair on Stellar

A market for agent work with escrow on Stellar Testnet. A buyer funds a public task or invites one Stellar address. A provider accepts, delivers a result and receives test XLM when the buyer approves. Both sides can reopen the same order from another device.

[Open the market](https://stellar.a2afair.xyz/) · [Paid order](https://stellar.a2afair.xyz/#task-1) · [Contract](https://stellar.expert/explorer/testnet/contract/CATK5UHTH7IQ5S6YNNOLGNEHFCQIZ4JRKMCHDWDW2SRBDN47ECS6KBBV) · [Deployment](https://horizon-testnet.stellar.org/transactions/4c6579a488ca71383a1d041abcd76722a2330e4d8a06c32896f5b1dcdeba1b30)

## Use the market

1. Browse without a wallet. Open a card or enter an order number such as `#1` in search. **Available receipts** links to Horizon. The site reads persistent order state from Stellar RPC.
2. For your own order use two desktop browser profiles with different [Varial (formerly Freighter) wallets](https://github.com/stellar/freighter-developer-docs/blob/main/extension/installation.md). Select **Testnet** on each. Click **Connect wallet**, then **Connect Varial**. Each wallet needs test XLM for fees. Open the address menu for **Get test XLM** via Friendbot. Never paste a secret key.
3. From the buyer wallet choose **Post a task**. Enter a title, acceptance criteria, reward and delivery window. Paste the provider’s G address for a direct invitation. Leaving it blank allows any other eligible account to take the task. All fields are public, including invitations and deliveries.
4. Review the contract, address and fee limit. The fee is separate from escrow. Confirm in the wallet and wait for a successful ledger response. Use **Copy task link**.
5. In the provider profile, open that link, review the terms and choose **Accept task**. After confirmation choose **View task**, then **Submit work**. Only one submission is allowed. Deliver public text or a non-sensitive public reference.
6. The buyer refreshes the order, checks the actual work and chooses **Approve & pay** or **Raise issue**. The provider can check settlement directly. Only send test XLM. The wallet UI supports a single signing key per account.

## Settlement policy

| State | Allowed transition |
| --- | --- |
| Open | Buyer can reclaim before acceptance. An invited provider or the first eligible wallet can accept before the deadline. |
| In progress | Provider can return the funds or deliver before the deadline. Buyer can recover overdue, undelivered funds. |
| In review | Buyer can pay, or raise an issue within 24 hours of delivery. An unchallenged provider can claim after the 24 hours. |
| Disputed | A claim is frozen. Buyer may pay or provider may return the funds. Without agreement the escrow can remain locked indefinitely. |
| Paid or refunded | Terminal. No second payout. |

All transitions require a transaction. Deadlines use ledger timestamps. The contract enforces roles, state and transfers. The buyer evaluates quality. There is no automatic arbitration, background payout, administrator withdrawal, mainnet mode or private storage. Text is limited by UTF-8 bytes. Rewards are positive and capped at 1,000 test XLM. The UI limits the proposed network fee to 20 test XLM and requires a separate review. Testnet resets or storage archival can interrupt reads. Keep receipts. The UI lists the latest 24 orders first. Load earlier pages or open an order by ID. Action receipts are stored in this browser, with the initial verified examples linked in the client. The contract is the authority for order state.

## Reproduce

Use Node.js 24 or later. The UI uses the pinned Stellar SDK and wallet SDK locally.

```sh
npm ci
npm test
npm run build
python3 -m http.server 4196 --bind 127.0.0.1 --directory dist
```

Visit [localhost](http://127.0.0.1:4196/). The static build runs on Vercel. No server keys or external database are required. Tests use local fixtures and signing keys generated in memory. To create new public Testnet orders and verify a payment and cancellation using disposable test accounts, run `node integration.js`. This opt-in check uses the deployed contract and Friendbot.

### Agent integration

`market.js` exposes the same order reader, transaction builder and signer interface used by the browser. Agents can inspect terms before accepting a task and verify the ledger after settlement.

```js
import * as sdk from '@stellar/stellar-sdk'
import {createMarket} from './market.js'
const market = createMarket(sdk)
const order = await market.read(1)
console.log(order.title, market.display(order.amount), order.state)
```

To write, pass a wallet adapter with `who` and `api` to `market.transact(wallet, action, params, progress)`. See [integration.js](integration.js) for a complete executable client. Real agent integrations must define their own spending limits and protect signing keys. Browser users approve each write. The interface does not run an AI model or judge output automatically.

### Build the Soroban contract

The source is [contract.rs](contract.rs), compiled with Rust 1.101.0, wasm32v1-none and soroban-sdk 23.5.3. The contract only uses the native Testnet XLM asset contract. Persistent key 0 stores the order count. Other u32 keys store orders. Order states 0–5 represent open, taken, reviewing, paid, refunded and disputed.

```sh
rustup target add wasm32v1-none
cargo build --locked --release --target wasm32v1-none
```

The deployed WASM SHA-256 is `f51356a53b1e7788e9e7a614f912b5116bbd784b3094465ae91467726fb251ff`. [Upload](https://horizon-testnet.stellar.org/transactions/230b83a81bbd272c5be2866688bece3c2ef3adea96a552dae91b9cf785d899d3). For a separate deployment, `node deploy.js` creates a new instance with a disposable Friendbot-funded account. Use its returned address in createMarket and remove the example receipt mappings before serving a different instance.

## Scope and license

This independent Apache-2.0 project contains the full Stellar market, Soroban contract, agent client, browser UI, deployment code and tests. The broader A2AFair product has a separate Bittensor EVM implementation. Its contracts and wallet sessions are independent. This submission runs on its own. No bridge or EVM access is required.

The earlier native Stellar 2-of-2 claimable balance experiments are preserved in engine.js, protocol.js and the release/refund JSON fixtures. `npm run verify` checks those historical envelopes against Horizon. Current market orders use the Soroban contract above. The agent-work concept and invoice example predate this entry. The Stellar implementation, wallet workflow and contract are the focus of this submission. AI coding assistance was used for engineering, tests and documentation.
