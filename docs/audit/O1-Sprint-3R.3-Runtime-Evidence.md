# Sprint 3R.3 runtime evidence

Each final execution log begins with the frozen source fingerprint. baseline-red.log records an expected anchor-diagnostic failure on the audited runtime. focused.log covers six AUX-01 cases. central-09.log and central-10.log are independent ordinary and 64-contender stress clusters. Each passed 5 tenancy, 13 original central and 83 hardening events (78 prior plus 5 new). Both verified process recovery, one simulated effect per installation, both product profiles and PostgreSQL restart. Windows and WSL Linux ordinary and race runs include named outcomes. Linux includes the Sprint 2R crash matrix and committed-disconnect recovery. The Linux child process entry point skips when invoked in its parent. Lint, type checking, Prisma generation, contract generation drift, 31 contract cases, both interoperability cases and Go vet passed. See the [command and checksum register](sprint-3r3-evidence/index.json).

| Evidence file | SHA-256 | Outcome |
|---|---|---|
| baseline-red.log | 4e5b44fa0fa766f9f4cfd947a869dc11055088633f5bc37c2a6f54408a73fe04 | EXPECTED_DIAGNOSTIC_FAILURE |
| baseline.log | 9951f62cf6403f5be2cab92efa4b81912438435de0282da50d0e320e3f15f97a | PASS |
| build-linux-race.log | 29aabb175864952d6ad31aef15ed433c441871db18994251ab3d51594f35ff21 | PASS |
| build-linux.log | 29aabb175864952d6ad31aef15ed433c441871db18994251ab3d51594f35ff21 | PASS |
| central-09.log | 5a33e38b76af6b8ec42c8b236ecc25f5914f18eb6ef1022e3ae15a0f4c1c25b3 | PASS |
| central-10.log | 02de346950a385fb0070d24c1d78089aa4e46063f3446d6a8eac60ae6f50004e | PASS |
| focused.log | 84902f97aa3362d02fc7061f8290fb39503dc4b8d001a2974cf9bc60a537444c | PASS |
| generate.log | c0fee9599c54e250cc4101e465afcfa25dddc16c58cee46af294a347647563a7 | PASS |
| lint.log | a3c9beb09d0be3f47f20b152343768083eb3bf2f339889d38d424f6f7f79dad0 | PASS |
| linux-cryptography.log | 6b3d0419fcb2111a02d79b254f86c0ead818dda5e4cfd884e7ded86dce3577cc | PASS |
| linux-local-helper.log | 2c9f1835ca3b5d32dc441935b47e82f58201b902057c7f23f7600b05ffe72bde | PASS |
| linux-local-policy.log | 6177204e71d60ece7f25146e3dda6fd238c682ee8ed0104cb33912262a394cc4 | PASS |
| linux-race-cryptography.log | 63e4a4d1059f9a84104f6ad164430a5e8af81c0c0d2a2960b153f0b945c5ee96 | PASS |
| linux-race-local-helper.log | cc345e259058ef2e579801fed004c12e1a9963217883ffb45da20e9bd948bee2 | PASS |
| linux-race-local-policy.log | 4fb79c5e3b7b7b64bb3433156c16415680eb8f4388fa17caea54096fe93065c6 | PASS |
| linux-race-site-agent.log | bdf4ab86daa41a52273d3304b1718e5cb6eebf48cf42f0a2a8824946027e8572 | PASS |
| linux-race-sprint2.log | ad3e5e9fb07b56ed67c0e6073d0025f5f01b1914ca952bb33e4dd7ca4b5ff594 | PASS |
| linux-site-agent.log | dff784f680296146037042dc9c884a2f33af60a1bd3e157c8a6857053f34cf41 | PASS |
| linux-sprint2.log | a49a03b0781783b9365a1ccac3d712194c9c563437850219deab9685279ed3be | PASS |
| prisma.log | b8002f4625f4c9c4b77583fb9647dbeb81181b34ba2b34763e433681f93ef76b | PASS |
| test-interop.log | 9887dbf783dd2d60eaae866b9ec47e3c134e678d612e36890a311d8c8f985127 | PASS |
| test.log | 76bfb401b23c6e1dfdf13c509273e409314b9abe54fadef0f475cb28f1e60799 | PASS |
| typecheck.log | 09d02f381a8ed7c8b180f453a26bc51da671a67f714b05fe4e56ff7129f14c2e | PASS |
| vet-linux.log | c0fee9599c54e250cc4101e465afcfa25dddc16c58cee46af294a347647563a7 | PASS |
| vet.log | c0fee9599c54e250cc4101e465afcfa25dddc16c58cee46af294a347647563a7 | PASS |
| windows-race.log | 3eb7656f7b85fec326a454162531826c28c2731736ddb5d62115de79060cdab1 | PASS |
| windows.log | ad98f4c8d123a6bcab928be2fa22db78284cad9b912ff7a052eca1868597c53b | PASS |
