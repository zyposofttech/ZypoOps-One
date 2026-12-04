# Sprint 3R.1 runtime evidence

Each central run starts a fresh PostgreSQL 16 SCRAM cluster. Runs 01–04 had earlier test inventories. Run 05 first reported all 70 hardening tests. The conservative frozen streak begins at 06. Run 10 used 64 competing calls. Each full run includes clean install, replay, legacy upgrade, FORCE RLS, runtime ACLs, 120 pooled transactions, four installations and both product profiles. Windows ran native Go binaries. Linux ran compiled Linux binaries as an unprivileged WSL user. The Go helper-process entry point skips in the parent process.

| Log | Exit | Command or evidence type | SHA-256 |
|---|---|---|---|
| baseline-central-failure.log | see log | focused or historical observation | 6d9505614851646eb158913500c830c3db3039d793028d5542c24542c2797aaa |
| baseline-witnesses.log | see log | focused or historical observation | 8a4b88c1de65d427d7799a5417edb7d85a7d588c38d0d9fc2ba443d8ef6fa0b6 |
| baseline.log | see log | focused or historical observation | ffbb1c80352b6e92e45332fd62b82fa4fb47a40ae57db1565442dfa27c893401 |
| build-linux-race.log | 0 | go test -c -o D:\ZypoOps-One\.work\sprint3r1\linux-race\ -race -ldflags -linkmode=external -extldflags=-Wl,--dynamic-linker,/mnt/host/d/ZypoOps-One/.work/linux-glibc/ld-linux-x86-64.so.2,-rpath,/mnt/host/d/ZypoOps-One/.work/linux-glibc ./... | f6fae633e1b00c2bb3660280c0feb1d0701230e8501610dd98a82fb63db5a164 |
| build-linux.log | 0 | go test -c -o D:\ZypoOps-One\.work\sprint3r1\linux\ ./... | f6fae633e1b00c2bb3660280c0feb1d0701230e8501610dd98a82fb63db5a164 |
| central-01.log | 0 | node infrastructure/local-development/tenancy.mjs | e5232bc010e5b9130677576bc2cd2fa933e587eb36b238f929d77e40f403b393 |
| central-02.log | 0 | node infrastructure/local-development/tenancy.mjs | a0231976a3fb68d897c03c3dc83486dbaf01d545c3ba6fdbf46ba0b3371f8604 |
| central-03.log | 0 | node infrastructure/local-development/tenancy.mjs | afe1aa69edeedb8272c5709b4d7bd866a118f0558d4e13849de3330b2df19050 |
| central-04.log | 0 | node infrastructure/local-development/tenancy.mjs | 3b9a25e17fae07f37a016b7055312fb6e0e40c17a7355f92744d3029c5657369 |
| central-05.log | 0 | node infrastructure/local-development/tenancy.mjs | bd0e01f6dad1e8cbae8742907bb0e8c354cd2349274105452f3966c213b452a5 |
| central-06.log | 0 | node infrastructure/local-development/tenancy.mjs | f354f666fd828ec3489661b2b1e752cc23391ffb4a30580be895a2d25a188185 |
| central-07.log | 0 | node infrastructure/local-development/tenancy.mjs | a4c639971d3ea545ee49f7eb265511645a77336cba71f6ff6c9c369f910a3568 |
| central-08.log | 0 | node infrastructure/local-development/tenancy.mjs | 4007e8a5596bf3df58db286bd97b3da44bfa66815795859bd4a93ba82f2d70a4 |
| central-09.log | 0 | node infrastructure/local-development/tenancy.mjs | f6dd8037f38bc71934099d846ff25383bcbb89235754df73e4e27c0ab8978d4c |
| central-10.log | 0 | node infrastructure/local-development/tenancy.mjs | cbcd1f02595eb83a55e6323669422254c40da0bf6f50b2b7988bcde0d1e10019 |
| central-11.log | 0 | node infrastructure/local-development/tenancy.mjs | b98e1c3d1d9eaf3c686f462d0c5fd65b7f785a16ab1b37a4856edf956bd4d19b |
| central-12.log | 0 | node infrastructure/local-development/tenancy.mjs | 53a3651d82a41bd1789ec22fd411cd2206a9a63781b1cd4cd0eb346dd8c111f0 |
| central-13.log | 0 | node infrastructure/local-development/tenancy.mjs | 42e8d556e6ef243df270ea398c1b07c94d66c03300a75ceb611aa3c8eecb8b53 |
| central-14.log | 0 | node infrastructure/local-development/tenancy.mjs | fa981237299bd1bbdefdc4218d93b75740dcbc9d4863f741d92aa35a27bb6a84 |
| central-15.log | 0 | node infrastructure/local-development/tenancy.mjs | a36498bddd8e708b29acf9ae1fe47ef6a0f0ba7492caa37ef55b6ba3c54aec80 |
| export-linux.log | see log | focused or historical observation | a630d14040ebc1d4abf5200b2029e1e0f0e56e8890ae56b94fb5041c8c6eafda |
| export-windows.log | see log | focused or historical observation | f3537ae73c3b771e9e6541aceadf89328d2dc005ac8e0527bb0db9beaf56c70e |
| frozen-lint.log | 0 | pnpm.cmd lint | e525215478153869d9d453ddda3298f60e4afc9c36b05fefafcd6bbca66e81da |
| frozen-typecheck.log | 0 | pnpm.cmd typecheck | 8aef6a41fde4293a7754a8bd473580baeae39e21d693ea7a17174c72dfafb61d |
| generate.log | 0 | node scripts/generate-types.mjs | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| lint.log | 0 | pnpm.cmd lint | e525215478153869d9d453ddda3298f60e4afc9c36b05fefafcd6bbca66e81da |
| linux-cryptography.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux/cryptography.test -test.v -test.count=1 | df1a85cb06381be0b4b99a1e2cce71c6d5b44ae8f37924eceb48fd152de83de9 |
| linux-local-helper.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux/local-helper.test -test.v -test.count=1 | 22475c79a91304cdde873180c0f519b0a1c84a668d24d1d4d5a8cb47910dd8cd |
| linux-local-policy.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux/local-policy.test -test.v -test.count=1 | 7d5b6136703557ce4a066f6c71f515590c564b49847b236b7f95b937087aca4f |
| linux-race-cryptography.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux-race/cryptography.test -test.v -test.count=1 | 2e3ba00db48cf85bd8e2967235fe97b66e83b363677c4bc0452eda9e763969a5 |
| linux-race-local-helper.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux-race/local-helper.test -test.v -test.count=1 | db48d268e84587e170ec6df9530bca9d0bc577d3602068947a71a837574a28d0 |
| linux-race-local-policy.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux-race/local-policy.test -test.v -test.count=1 | 51d3423f5649214bf7355fb3e05f40d73cc79f7b8fc62e0131c76649f46e9098 |
| linux-race-site-agent.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux-race/site-agent.test -test.v -test.count=1 | f6f5ba2acf10cef829bf7a43b19c1cdc4e49bb4d4dc67f7fc62692af30e01b2f |
| linux-race-sprint2.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux-race/sprint2.test -test.v -test.count=1 | 31490a52063fa98ab5233d85e050099ac697546c402980b0ddc4109a91032a77 |
| linux-site-agent.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux/site-agent.test -test.v -test.count=1 | ef2d403df45a6efe859929288ca52f79e0bb8c4a0c941aa7bcb199927e2ecc43 |
| linux-sprint2.log | 0 | wsl.exe -d docker-desktop -u nobody --exec /mnt/host/d/ZypoOps-One/.work/sprint3r1/linux/sprint2.test -test.v -test.count=1 | 19e22f8fc27cd25e260a80e5b25f596283ac15c1957fd8e9858c6bf216728a13 |
| prisma.log | 0 | node node_modules/prisma/build/index.js generate --schema packages/database/schema.prisma | ade1ae45d956674011d89e23c87d2ee83a48ff94df0ad8864486a957d0d73a68 |
| source-freeze.log | see log | focused or historical observation | efb9d6b5750551aa9d2334c254f0f3af54e812b0a3a7e16e47a5d4ef451806f2 |
| static-final.log | see log | focused or historical observation | 910cbed12312e9a1b63f800fd22e79679c68dbfe0df35a128e12a4da466d4859 |
| test-interop.log | 0 | pnpm.cmd test:interop | e57c260824f43e2e3a614434771b5f0d2b63576dc1d38b81fcfd61e803fafb08 |
| test.log | 0 | pnpm.cmd test | bb81400d26e3cd2e52574f916762a9b7b7e400320b3dd32261d825dd5977efbd |
| typecheck.log | 0 | pnpm.cmd typecheck | 8aef6a41fde4293a7754a8bd473580baeae39e21d693ea7a17174c72dfafb61d |
| vet-linux.log | 0 | go vet ./... | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| vet.log | 0 | go vet ./... | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| wave-b.log | see log | focused or historical observation | b7bc1a1fda0bd95664536facf2a797e8e98ab9793b286f624ea7cdd423258b4e |
| wave-c.log | see log | focused or historical observation | 4d5b99061a5e735f76c597c104130d78e5bf16cf95e533902cf540d0fb0673fb |
| wave-d.log | see log | focused or historical observation | 1c54aebbce7ff6b379bb3cae904fc6c96bdc5b3ab23a31b69a37c5c130ece407 |
| wave-e.log | see log | focused or historical observation | 9c052f55b83da4cd550a5fb77dac7483a23d18a76a5d55aefdd555d315da3273 |
| wave-f.log | see log | focused or historical observation | 687ceb1af0dcc091a4c6792b373796853b0eeb88ef2a8d0ad2e047be7fa65fb8 |
| windows-race.log | 0 | go test -count=1 -race -json ./... | 7b52e69e7620c0b50d193866109afb78208ecb526871623d268e54318b58d2d6 |
| windows.log | 0 | go test -count=1 -json ./... | c7c72ede93de62bb64cb19f4e61aef5d51e87817926298e26480c5d439e09349 |

Focused wave counts B through F were 12, 13, 1, 14 and 18. These overlap the full suites. Sandbox startup and tooling permission failures supplied no test result. A separate focused lock-test launcher was refused by automatic approval review due to its usage limit. The same tests ran in the already authorized full suite. The original failed simultaneous poll remains in baseline-central-failure.log. Full machine commands and environment overrides are in [the register](sprint-3r1-evidence/index.json).
