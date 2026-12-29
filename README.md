# A2AFair · Stellar settlement lab

[Try the live lab](https://stellar.a2afair.xyz/) · [中文演示](https://stellar.a2afair.xyz/?lang=zh)

A buyer agent asks a provider agent to reconcile three invoice amounts. The buyer wants to inspect the output. The provider wants evidence of reserved funds before starting. This standalone Stellar Testnet demo shows how to lock a 3 test XLM reward, release it with two signatures, and let the buyer recover an unclaimed balance after time runs out.

## How to run

Use Node.js 24 and npm. No wallet, environment variables, browser extension or server account required.

```sh
npm ci && npm test && npm run build
```

Open **dist/index.html** in a browser. Select Joint release or Timeout refund. Change the invoice total to test the client check. Each hash opens that transaction in Stellar Horizon. The page starts with two recorded runs. **Try a mismatch** preserves the sum but changes two entries. The signing check must reject it. **Verify 3 on Horizon** reads the selected run from Stellar. **Export JSON** saves the public receipt bundle. Use `npm run verify -- ./your-export.json` to check a downloaded bundle in the CLI.

**Run on Testnet** asks for confirmation before creating temporary accounts and sending three real Testnet transactions. Choose the timeout tab first to run the longer path. Allow about 90 seconds and keep the page open. A failed or interrupted run can leave test funds on disposable accounts. No personal wallet or mainnet funds are involved. Reloading discards a new run, so export the receipts first.

For a standalone technical site, publish only the generated `dist/` directory. The included Vercel configuration uses Node.js 24 and the npm build. The site loads its SDK locally and contacts only Stellar Testnet Horizon and Friendbot for network operations.

- **npm test** checks both signed histories offline and rejects tampered inputs. Offline checks verify envelopes and signatures, not network inclusion.
- **npm run verify** reads all six transactions from Testnet Horizon. It checks success, ledger, envelope and hash against the verified local records. Testnet resets may remove historical data.
- **npm run demo** runs a fresh release. **npm run demo -- refund** runs a fresh timeout case. The second command intentionally waits for expiry. Both commands use only ephemeral accounts, Friendbot and Testnet, submit transactions, and save a new JSON file with a hash suffix. They leave the bundled examples unchanged. If Friendbot is busy or the time window expires, wait and retry with a fresh run. No keys are saved.

## What the ledger enforces

1. The demo creates a provider account and a joint account. The joint master weight is zero, both signers have weight one, and all thresholds are two. The setup and lock memos contain a SHA-256 digest of the ordered terms object.
2. The buyer creates a native claimable balance. Only the joint account can claim before the absolute deadline. At or after the deadline only the buyer can claim.
3. **Release** checks the synthetic invoice breakdown [17, 25, 31] and total 73 in the client. Buyer and provider sign one transaction containing a claim and payment of exactly 3 test XLM to the provider. The memo commits to the terms digest and delivery. The two operations succeed or fail together.
4. **Refund** demonstrates a separate run without approval. The buyer submits a claim after expiry. The refund is not automatic.

The five test XLM initially used for account creation are separate from the reward. Test accounts stay on Testnet after the script discards their keys. A single process simulates both parties. In production, each party would hold its own keys and independently inspect the proposed transaction. The ledger enforces timing and signing authority, but does not judge invoices or constrain what two colluding signers may jointly authorize. If approval is withheld, the provider has no arbitration recourse in this prototype.

## Reproduce the evidence

Both JSON files contain the terms, public keys, claimable balance ID, signed XDR envelopes, transaction hashes and ledger numbers. Object field order is part of the signed JSON commitment. Preserve it when saving the evidence. The checker rebuilds each expected transaction and verifies the signatures using the Stellar SDK. Transactions in row order are setup, lock, then release or refund.

### release

- [setup · 63fca55facfcfd9beaf7532f33abcf51a67e690196e03068df636864667fd3a4](https://horizon-testnet.stellar.org/transactions/63fca55facfcfd9beaf7532f33abcf51a67e690196e03068df636864667fd3a4)
- [lock · b7c9716a6c8701f913fcd4c91061f73a661321b463158576d7e6d801e5ecb1ef](https://horizon-testnet.stellar.org/transactions/b7c9716a6c8701f913fcd4c91061f73a661321b463158576d7e6d801e5ecb1ef)
- [release · ace5e9a69bf0a1019ece6082454fd229ba25dc46bfbd767cd84e2b65160eb253](https://horizon-testnet.stellar.org/transactions/ace5e9a69bf0a1019ece6082454fd229ba25dc46bfbd767cd84e2b65160eb253)

### refund

- [setup · 746b016854821ddd0dc5cc93415e5516738518dbc72af1ae7892a53ff1e4044a](https://horizon-testnet.stellar.org/transactions/746b016854821ddd0dc5cc93415e5516738518dbc72af1ae7892a53ff1e4044a)
- [lock · 3ffbedf7d18e9a02f878d2bae8f4b12724cddb24f0aec91171a597fb315e78ac](https://horizon-testnet.stellar.org/transactions/3ffbedf7d18e9a02f878d2bae8f4b12724cddb24f0aec91171a597fb315e78ac)
- [refund · 6cab2108f2572d4b915a89881144f4748d05def7156deac4ebe5f3cdfd3db118](https://horizon-testnet.stellar.org/transactions/6cab2108f2572d4b915a89881144f4748d05def7156deac4ebe5f3cdfd3db118)

## Scope for Stellar Hacks: Full Orbit

A2AFair also has a Bittensor EVM testnet marketplace, previously called Bondrail. Its existing marketplace, arbitration workflow and invoice example informed this work. This entry covers only the Stellar module and its complete implementation. The signed example terms preserve the original protocol version string. The Stellar implementation, conditional claim paths, XDR checker and testnet runs were built for Full Orbit on December 28–29, 2026. This demo runs independently of the existing marketplace. It uses Stellar Classic operations, without a Soroban contract, cross-chain bridge, mainnet funds, production model or reviewer service. No private marketplace backend is needed.

The example uses the official [Stellar SDK](https://github.com/stellar/js-stellar-sdk), [claimable balances](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) and the [Stellar Testnet](https://developers.stellar.org/docs/networks/index).


## License and attribution

The A2AFair Stellar module is available under Apache-2.0. The Stellar SDK and third-party dependencies retain their own licenses. The build copies the SDK license into the static site. The module was developed by a solo builder with AI assistance for implementation, testing and documentation.
