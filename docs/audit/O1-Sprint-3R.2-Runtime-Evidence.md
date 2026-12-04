# Sprint 3R.2 runtime evidence

All test environments were local and synthetic. The current runtime fingerprint is 84e76adec68b3a60210242e1e9ab28404737f9c803cbbeddc5d09d74d514229b. Iterations 01 and 02 passed on evolving sources. Iteration 03 failed before the deferred-check boundary because the fixture inserted through an unscoped administrative transaction. Migration 004 correctly denied consumption under FORCE RLS. The corrected fixture prepares the signer as administrator and performs the insertion, tentative consumption check and deferred expiry assertion through the scoped runtime role. The original failing log is retained. Final runs use independent SCRAM PostgreSQL 16 clusters, migrate a populated 001 through 005 database to 006 and replay the ledger. Each successful final run checks five tenancy groups, 13 original central pass events and 78 hardening cases (33 + 37 + 8). The 13 already include subtest pass events. Stress run 10 used 64 contenders. Every final run stopped and restarted its database and compared every revision ID and confirmation flag before and after.

The API crash cases fork a real child, wait for its post-commit IPC barrier, then kill the child before it responds. The surviving process reconstructs state from PostgreSQL. Separate tests inject a response-channel failure both before and after evidence persistence. The deferred-trigger case waits for the database deadline after successful insertion and one-time consumption and then forces the constraint check inside that transaction.

The historical checkout and Git ZIP were recreated using Windows Git and native WSL Git on the published baseline. Each materialization verified 42 + 30 + 33 + 51 registered logs and four archived audits. Frozen source comparison covers migrations 001 through 005 and generated binding drift. Windows ordinary and race each reported 86 named passes. Native Linux ordinary and race each reported 228 named passes and one helper skip. These totals include subtests; the Linux helper-process entry point skips in the parent. The Linux suites exercised the 21-case crash matrix, socket authorization and CR04. Recorded commands, environment overrides and hashes are in [the machine-readable register](sprint-3r2-evidence/index.json). The owner-decision log is the original supplied attachment. Setup diagnostics identify a sandbox network denial and a redundant concurrent Windows Prisma generation failure.

| Execution | Exit | Tenancy / original central / combined hardening | Database restart verified |
|---|---:|---|---|
| central-01.log | 0 | [5, 13, 77] | False |
| central-02.log | 0 | [5, 13, 77] | True |
| central-03.log | 1 | [5, 13, 77] | False |
| central-04.log | 0 | [5, 13, 78] | True |
| central-05.log | 0 | [5, 13, 78] | True |
| central-06.log | 0 | [5, 13, 78] | True |
| central-07.log | 0 | [5, 13, 78] | True |
| central-08.log | 0 | [5, 13, 78] | True |
| central-09.log | 0 | [5, 13, 78] | True |
| central-10.log | 0 | [5, 13, 78] | True |
| central-11.log | 0 | [5, 13, 78] | True |
| central-12.log | 0 | [5, 13, 78] | True |
| central-13.log | 0 | [5, 13, 78] | True |

## Evidence hashes

| File | SHA-256 |
|---|---|
| baseline.log | b53863097a2de1e11547167c72bdecc7defbbf0d8a5c39cf086423e8b6908d0a |
| build-linux-race.log | f6fae633e1b00c2bb3660280c0feb1d0701230e8501610dd98a82fb63db5a164 |
| build-linux.log | f6fae633e1b00c2bb3660280c0feb1d0701230e8501610dd98a82fb63db5a164 |
| candidate-lint.log | e525215478153869d9d453ddda3298f60e4afc9c36b05fefafcd6bbca66e81da |
| candidate-typecheck.log | 8aef6a41fde4293a7754a8bd473580baeae39e21d693ea7a17174c72dfafb61d |
| central-01.log | 75add52e61a788eb8b50d8f1d91cdc4f7a6f620e9676fd1b01803516e777217e |
| central-02.log | 2f7d7a18a769d22f9c0785f1b952654be7250abfb290ecc67a53c0dba6eb7b88 |
| central-03.log | b8bc40db1fedea6eae0d826984157d0fa9b28f60d69cf8b4f225504e9d295f18 |
| central-04.log | 97ef756208e52b7b88cf3de34b350fe984bad70823ebc0a01fd292df1252adce |
| central-05.log | 5ca5f0da32de2d94fdba5b9c4750a542d0d83bb01bbf9c77233f375f07be5cd2 |
| central-06.log | a162b518362b3cc82cb0ce35c238d15e210e50dbf7e41e1c267223b5021d87b3 |
| central-07.log | 386db48bd8d5a36abade1f9b8183a0d0adf2d8745e85c15fe0cdaffec0e5d141 |
| central-08.log | 385ea3c0bf173357231fab8aea6293d2c9e30f153bac90b4aee73c20d0c61c76 |
| central-09.log | 1d4e91f69227be3cc6b49ee8b1030923e11bb065e34746a5c7041a153cdd1f17 |
| central-10.log | ef643287692e41ff92f683c263c7009c751c7205065c8e890f178bfcfa0483be |
| central-11.log | 54db2c097b709eb886e8a91527cc76f25c4797015ae0f63716567b2bb2616ac5 |
| central-12.log | 7ea5f3e8d53c20a04af1b412ec9676d0f0d3b8722494590955d3948969306a80 |
| central-13.log | 19c9f57958488c86ad9182dcb0ff3844cdc7ceaf5047841832c98b78dc27aac3 |
| export-linux.log | 506ce521e555919381404202e9779ad15c3fa5ec80809725a4a89bab53f84f63 |
| export-windows.log | 7066b552419c3817a904c9b864beebb7d2b03287aa50b2fe40ba007a35eee4c1 |
| freeze-after-fixture.log | 435dd788cd5e4acfc1c323edb0befcf90b388f1a47794576921ae7a6d3e01f98 |
| freeze.log | cad8ffe7d9aaccfa50f69ae1997c80bbcc9dcc51d1c4965118de6f149234f107 |
| frozen-lint.log | e525215478153869d9d453ddda3298f60e4afc9c36b05fefafcd6bbca66e81da |
| frozen-typecheck.log | 8aef6a41fde4293a7754a8bd473580baeae39e21d693ea7a17174c72dfafb61d |
| generate.log | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| lint.log | e525215478153869d9d453ddda3298f60e4afc9c36b05fefafcd6bbca66e81da |
| linux-cryptography.log | 6f5fe806f5d0d51918b31697e1632eaed0c767136ee6f75a2655b389ca669326 |
| linux-local-helper.log | ffeac81068d52b61442d520e8627d505dfb489cb4e3233f2bdefdd1ef430b3b5 |
| linux-local-policy.log | a11c02d78eeb73fc252b37fb5176fe3f5c1136b8def7c25057270b8b2d274d9c |
| linux-race-cryptography.log | b65209e339d22c69875551a156d8a5e0ee0365c3861333c7fde44913618da019 |
| linux-race-local-helper.log | 448f171f03e5d58309199de89001f5919070dfa3ff09372f9abc3724280f1346 |
| linux-race-local-policy.log | cfc3412059efdf27c8ac233104d1bc005281894f2805082b109993c8805d590d |
| linux-race-site-agent.log | b6a3690f123ed696b0bdbe3932f430439b7c573fb9b6bd00ee3d5f0830a850da |
| linux-race-sprint2.log | 93a2cf0b7da9331437d1fc36411836b80dc7e56f2c39c7e7c79e1b6d91ddc8db |
| linux-site-agent.log | 01b3c69cf51b97d4380ec5fbbda84595d9950bad5d1e4493e1c31a47ea0f0dc9 |
| linux-sprint2.log | d1adf605624ef93d135e658f49a030c7cb70dca826fabeb1f26aea2c195d71df |
| owner-decision.log | 7ce1dd36fda0c7da03ac877de46b50ed3f38834e03c0824e280d8c6d01cc1bbf |
| prisma.log | 0a40901888a5d44dcb0ff739ca7eea6a681a65c46d254be3202043bc0cc4ce32 |
| setup-diagnostics.log | d3f15e4d8c9e2c26e01bbacfbd946752a370697db7a9a39d98a67cfa333f6942 |
| test-interop.log | 6b47949f11ca510db2b16789eb189f84d0c35b210174debf9912a26dbe882d5f |
| test.log | 061a0a0e0df2740e809cd677081ed14b8cde8fe6141adad52cf218bc220e0851 |
| typecheck.log | 8aef6a41fde4293a7754a8bd473580baeae39e21d693ea7a17174c72dfafb61d |
| vet-linux.log | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| vet.log | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| windows-race.log | ac658888ca915263a9b731c41f2cfd8931e174477e5768dfe3a5f76b5eeedaae |
| windows.log | fee5e080a5205f30727f65522d7bb95f1e38217f7f5da00409873d9332e868ee |
