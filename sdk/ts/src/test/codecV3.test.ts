import assert from "node:assert/strict";
import test from "node:test";
import {
  AstroOracleClient,
  MAINNET_PRESET,
  ONYX_TESTNET_PRESET,
  bytesToHexV3,
  computeFeedsMerkleTreeV3,
  decodeBatchEnvelopeBase64V3,
  decodePullEnvelopeBase64V3,
  verifyEnvelopeProofSignaturesV3,
  verifyFeedInclusionV3,
} from "../index.js";

const VEC_CHAIN_ID = "onyx-1";
const VEC_REALM_PATH = "gno.land/r/astrooracle/oracle_v3";
const VEC_ROOT_5_HEX = "30def99b23149bc13b8c62b76bc532a26096b01fad57bca3126fe179a96470cd";
const VEC_TS = 1797040000n;

const VEC_BATCH_5FEEDS_3OF5_EP6_B64 =
  "AQEAAAAAAAAABgAAAABrHKeAAAUw3vmbIxSbwTuMYrdrxTKiYJawH61XvKMSb+F5qWRwzQABAAAAAAX8DwgIAAAAAAAAAAACAAAEQmTM3GAIAAAAAAAAAAADAAAAIbaagmAIAAAAAAAAAAAEAAAAAABEFbAIAAAAAAAAAAAFAAAAAAX2y2AIAAAAAAAAAADHAwAAhJY20Iuf2ZvoFDC9uDqoYFaEJ3sobb6Mc3k1b65mRZB1f5AqZ1jR+AQftPqdFZML/xEN+WRX3M76JRCMMZ+LDAABSKgXgLC2wB8k6hTEFJV0ENt64sIZgwD2dUM+FD4j+JBnctJx1JGn9zz56YTXu4PDwoQEZUv/K0j60T4dCDXuBQACY3IWxQcefTZqo/f67FjfflwU6g+61t58/426VGoDNemz2pIANKdrjFQWRz7GQEpIAJfXLye0akMq+/n+pjF/Cg";

const VEC_PULL_1FROM5_3OF5_EP6_B64 =
  "AQEAAAAAAAAABgAAAABrHKeAAAUw3vmbIxSbwTuMYrdrxTKiYJawH61XvKMSb+F5qWRwzQACAAAEQmTM3GAIAAAAAAAAAAABAAUDkBSLJS99hy3OhUNTZ+jFkOEWyt5WLVlDA/JF48QQxLpOF3uVoIRL67T7b1IEZ5ZLaDN1tnd9de76z+cMUZJx//HHBJo95hCG41fsWD0aias+wUdFr7sv0OtbKTmJ+gHkAMcDAACEljbQi5/Zm+gUML24OqhgVoQneyhtvoxzeTVvrmZFkHV/kCpnWNH4BB+0+p0Vkwv/EQ35ZFfczvolEIwxn4sMAAFIqBeAsLbAHyTqFMQUlXQQ23riwhmDAPZ1Qz4UPiP4kGdy0nHUkaf3PPnphNe7g8PChARlS/8rSPrRPh0INe4FAAJjchbFBx59Nmqj9/rsWN9+XBTqD7rW3nz/jbpUagM16bPakgA0p2uMVBZHPsZASkgAl9cvJ7RqQyr7+f6mMX8K";

const VEC_PUB_HEXES = [
  "8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c",
  "8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394",
  "ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1",
  "ca93ac1705187071d67b83c7ff0efe8108e8ec4530575d7726879333dbdabe7c",
  "6e7a1cdd29b0b78fd13af4c5598feff4ef2a97166e3ca6f2e4fbfccd80505bf1",
];

test("v3 Go/Gno/TS byte-for-byte parity: decode, Merkle root, inclusion, and Ed25519", async () => {
  const batch = decodeBatchEnvelopeBase64V3(VEC_BATCH_5FEEDS_3OF5_EP6_B64);
  assert.equal(batch.committeeEpoch, 6n);
  assert.equal(batch.timestamp, VEC_TS);
  assert.equal(batch.feeds.length, 5);
  assert.equal(bytesToHexV3(batch.merkleRoot), VEC_ROOT_5_HEX);
  assert.equal(batch.feeds[1].feedId, 2);
  assert.equal(batch.feeds[1].price, 4683205500000n);

  const tree = computeFeedsMerkleTreeV3(batch.feeds);
  assert.equal(tree.rootHex, VEC_ROOT_5_HEX);

  const sigCheck = await verifyEnvelopeProofSignaturesV3({
    chainId: VEC_CHAIN_ID,
    realmPath: VEC_REALM_PATH,
    committeeEpoch: batch.committeeEpoch,
    timestamp: batch.timestamp,
    merkleRoot: batch.merkleRoot,
    proofBytes: batch.proofBytes,
    signersBySlotId: VEC_PUB_HEXES,
    threshold: 3,
  });
  assert.equal(sigCheck.count, 3);

  const pull = decodePullEnvelopeBase64V3(VEC_PULL_1FROM5_3OF5_EP6_B64);
  assert.equal(pull.leaf.feedId, 2);
  assert.equal(pull.leaf.price, 4683205500000n);
  assert.equal(pull.leafIndex, 1);
  assert.equal(pull.totalLeaves, 5);
  assert.equal(bytesToHexV3(pull.merkleRoot), VEC_ROOT_5_HEX);
  assert.equal(
    verifyFeedInclusionV3(pull.merkleRoot, pull.leaf, pull.leafIndex, pull.totalLeaves, pull.aunts),
    true
  );

  const pullSigCheck = await verifyEnvelopeProofSignaturesV3({
    chainId: VEC_CHAIN_ID,
    realmPath: VEC_REALM_PATH,
    committeeEpoch: pull.committeeEpoch,
    timestamp: pull.timestamp,
    merkleRoot: pull.merkleRoot,
    proofBytes: pull.proofBytes,
    signersBySlotId: VEC_PUB_HEXES,
    threshold: 3,
  });
  assert.equal(pullSigCheck.count, 3);

  // Tampering a leaf fails inclusion verification.
  assert.equal(
    verifyFeedInclusionV3(
      pull.merkleRoot,
      { ...pull.leaf, price: pull.leaf.price + 1n },
      pull.leafIndex,
      pull.totalLeaves,
      pull.aunts
    ),
    false
  );
});

test("v3 Adena message builders produce valid /vm.m_call payloads", () => {
  const client = new AstroOracleClient(ONYX_TESTNET_PRESET);
  const caller = "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x";

  const mBatch = client.buildUpdateBatchV3Message({
    caller,
    batchBase64: VEC_BATCH_5FEEDS_3OF5_EP6_B64,
  });
  assert.equal(mBatch.value.func, "UpdateBatchBase64");
  assert.equal(mBatch.value.pkg_path, ONYX_TESTNET_PRESET.oracleV3Realm);
  assert.deepEqual(mBatch.value.args, [VEC_BATCH_5FEEDS_3OF5_EP6_B64]);

  const mPull = client.buildVerifyAndUpdatePullV3Message({
    caller,
    pullBase64: VEC_PULL_1FROM5_3OF5_EP6_B64,
    minTimestamp: 1797040000,
    maxAgeSec: 60,
  });
  assert.equal(mPull.value.func, "VerifyAndUpdatePullBase64");
  assert.deepEqual(mPull.value.args, [VEC_PULL_1FROM5_3OF5_EP6_B64, "1797040000", "60"]);

  const mDep = client.buildDepositSubscriptionMessage({ caller, send: "500000ugnot" });
  assert.equal(mDep.value.func, "DepositSubscription");
  assert.equal(mDep.value.pkg_path, ONYX_TESTNET_PRESET.feeEscrowRealm);
  assert.equal(mDep.value.send, "500000ugnot");

  const mWdr = client.buildWithdrawSubscriptionMessage({ caller, amountUgnot: 250000n });
  assert.equal(mWdr.value.func, "WithdrawSubscription");
  assert.deepEqual(mWdr.value.args, ["250000"]);

  const mClaim = client.buildClaimValidatorRewardsMessage({ caller });
  assert.equal(mClaim.value.func, "ClaimValidatorRewards");
  assert.deepEqual(mClaim.value.args, []);
});

test("MAINNET_PRESET and forMainnet() configure gnoland-1 full-stack realms under nym-astro000", () => {
  const mainnet = AstroOracleClient.forMainnet();
  assert.equal(mainnet.config.chainId, "gnoland-1");
  assert.equal(mainnet.config.rpcUrl, "https://rpc.gno.land:443");
  assert.equal(mainnet.config.oracleRealm, "gno.land/r/nym-astro000/astrooracle/oracle_v2");
  assert.equal(mainnet.config.oracleV3Realm, "gno.land/r/nym-astro000/astrooracle/oracle_v3");
  assert.equal(mainnet.config.committeeRealm, "gno.land/r/nym-astro000/astrooracle/committee");
  assert.equal(mainnet.config.feeEscrowRealm, "gno.land/r/nym-astro000/astrooracle/fee_escrow");
  assert.equal(mainnet.config.porRealm, "gno.land/r/nym-astro000/astrooracle/por_v2");
});
