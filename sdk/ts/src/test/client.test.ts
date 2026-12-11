import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";
import {
  AstroOracleClient,
  deviationBpsBigInt,
  encodeSigningPayload,
  formatFixedBigInt,
  mulDivBigInt,
  parseFixedBigInt,
  scaleFixedBigInt,
  verifyPriceBundle,
} from "../index.js";
import type { AdenaProvider, PriceBundle, SignedObservation } from "../types.js";

function sampleBundle(override: Partial<PriceBundle> = {}): PriceBundle {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    feed_id: "GNOT/USD",
    decimals: 8,
    median_price: 3782500,
    median_timestamp: nowSec - 2,
    signer_count: 3,
    threshold: 3,
    quorum_met: true,
    observations: [
      {
        price: 3782500,
        timestamp: nowSec - 2,
        pub_key_hex: "aa".repeat(32),
        signature_hex: "bb".repeat(64),
      },
    ],
    packed_observations: `3782500,${nowSec - 2},${"aa".repeat(32)},${"bb".repeat(64)}`,
    ...override,
  };
}

test("AstroOracleClient fetches fresh bundles, queries Onyx ABCI, and builds Adena/CLI calls", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const gnotBundle = sampleBundle({ feed_id: "GNOT/USD", median_timestamp: nowSec - 2 });
  const staleBundle = sampleBundle({
    feed_id: "STALE/USD",
    median_timestamp: nowSec - 500,
  });
  const noQuorumBundle = sampleBundle({
    feed_id: "NOQUORUM/USD",
    signer_count: 1,
    quorum_met: false,
  });

  const srv = http.createServer((req, res) => {
    if (req.url === "/v1/prices/GNOT%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(gnotBundle));
      return;
    }
    if (req.url === "/v1/prices/STALE%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(staleBundle));
      return;
    }
    if (req.url === "/v1/prices/NOQUORUM%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(noQuorumBundle));
      return;
    }
    if (req.url === "/v1/prices") {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          chain_id: "onyx-1",
          realm_path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
          feeds: [gnotBundle, staleBundle, noQuorumBundle],
        })
      );
      return;
    }
    if (req.url === "/v1/ticks/BTC%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          feed_id: "BTC/USD",
          decimals: 8,
          mark_price: 4691820000000,
          bid_price: 4690881636000,
          ask_price: 4692758364000,
          timestamp: nowSec,
          emitted_at_ms: nowSec * 1000,
          stream_seq: 42,
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          observations: gnotBundle.observations,
          packed_observations: gnotBundle.packed_observations,
        })
      );
      return;
    }
    if (req.url === `/v1/ticks/at?feed=BTC%2FUSD&after_ts=${nowSec - 5}`) {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          feed_id: "BTC/USD",
          decimals: 8,
          mark_price: 4692000000000,
          bid_price: 4691061600000,
          ask_price: 4692938400000,
          timestamp: nowSec - 4,
          emitted_at_ms: (nowSec - 4) * 1000,
          stream_seq: 43,
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          observations: gnotBundle.observations,
          packed_observations: gnotBundle.packed_observations,
        })
      );
      return;
    }
    if (req.url === "/v1/reserves/stGNOT%2FGNOT") {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          reserve_id: "stGNOT/GNOT",
          asset_symbol: "stGNOT",
          custodian: "AstroStake Validator Escrow",
          asset_type: "LST",
          decimals: 6,
          reserves_scaled: 12485000000000,
          liabilities_scaled: 12260000000000,
          nav_scaled: 101835236,
          backing_ratio_bps: 10183,
          timestamp: nowSec,
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          attestations: [],
          packed_attestations: "12485000000000|12260000000000|101835236|1700000000|aa|bb",
        })
      );
      return;
    }
    if (req.method === "POST" && req.url === "/") {
      const stateJson = JSON.stringify({
        chain_id: "onyx-1",
        block_height: 1701188,
        block_time: nowSec,
        global_paused: false,
        admin: "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
        guardian: "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
        threshold: 3,
        signer_count: 3,
        signers: [],
        feeds: [],
      });
      const gnoResult = `("${stateJson.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}" string)`;
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            response: {
              ResponseBase: {
                Data: Buffer.from(gnoResult, "utf8").toString("base64"),
              },
            },
          },
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end("not found");
  });

  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const client = AstroOracleClient.forOnyx({
      rpcUrl: baseUrl,
      aggregatorUrl: baseUrl,
      boltUrl: baseUrl,
      porUrl: baseUrl,
    });

    const porProof = await client.fetchReserveProof("stGNOT/GNOT");
    assert.equal(porProof.reserve_id, "stGNOT/GNOT");
    assert.equal(porProof.backing_ratio_bps, 10183);

    const porMsg = client.buildPoRUpdateMessage({
      caller: "g1user",
      reserveID: porProof.reserve_id,
      packedAttestations: porProof.packed_attestations,
    });
    assert.equal(porMsg.value.func, "UpdateReservePacked");

    const applyMsg = client.buildSignerApplyMessage({
      caller: "g1user",
      pubKeyHex: "aa".repeat(32),
      moniker: "node-1",
      organization: "AstroLab",
      region: "ap-southeast-1",
      contact: "@justinx",
      infraSpec: "4vCPU/8GB",
    });
    assert.equal(applyMsg.value.func, "ApplyAsSigner");

    const boltTick = await client.fetchBoltTick("BTC/USD");
    assert.equal(boltTick.feed_id, "BTC/USD");
    assert.equal(boltTick.stream_seq, 42);
    assert(boltTick.bid_price < boltTick.mark_price && boltTick.ask_price > boltTick.mark_price);

    const commitMsg = client.buildBoltCommitMessage({
      caller: "g1user",
      feedID: "BTC/USD",
      side: "LONG",
      sizeUSD: "100000000000",
      leverageBps: 100000,
      refPrice: boltTick.mark_price,
      maxSlippageBps: 500,
    });
    assert.equal(commitMsg.value.func, "CommitPerpOrder");

    const settleMsg = client.buildBoltSettleMessage({
      caller: "g1user",
      orderID: 1,
      streamSeq: boltTick.stream_seq,
      packedObservations: boltTick.packed_observations,
    });
    assert.equal(settleMsg.value.func, "SettlePerpOrderWithBolt");

    const bundle = await client.fetchPullBundle("GNOT/USD", { maxAgeSec: 60 });
    assert.equal(bundle.feed_id, "GNOT/USD");
    assert.equal(bundle.median_price, 3782500);

    await assert.rejects(
      () => client.fetchPullBundle("STALE/USD", { maxAgeSec: 60 }),
      /stale/i
    );
    await assert.rejects(
      () => client.fetchPullBundle("NOQUORUM/USD"),
      /quorum/i
    );

    const validBundles = await client.fetchAllPullBundles({ maxAgeSec: 60 });
    assert.equal(validBundles.length, 1);
    assert.equal(validBundles[0].feed_id, "GNOT/USD");

    const packedBatch = AstroOracleClient.packBatchPayload([gnotBundle]);
    assert(packedBatch.startsWith("GNOT/USD|3782500,"));

    const state = await client.getOnChainState();
    assert.equal(state.chain_id, "onyx-1");
    assert.equal(state.block_height, 1701188);
    assert.equal(state.threshold, 3);

    const mockAdena: AdenaProvider = {
      GetAccount: async () => ({ data: { address: "g1user" } }),
      DoContract: async (params) => {
        assert.equal(params.messages[0].value.func, "EvaluatePositionWithPull");
        assert.equal(params.gasWanted, 60_000_000);
        return { code: 0, status: "success", data: { hash: "TX_ONYX_1" } };
      },
    };
    const res = await client.executeWithPullViaAdena({
      caller: "g1user",
      pkgPath: client.config.vaultRealm!,
      func: "EvaluatePositionWithPull",
      args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
      feedID: "GNOT/USD",
      adena: mockAdena,
    });
    assert.equal(res.txHash, "TX_ONYX_1");

    const cli = client.buildGnokeyCommand({
      func: "UpdatePricePacked",
      args: ["GNOT/USD", bundle.packed_observations],
      send: "500000ugnot",
    });
    assert(cli.includes("-gas-wanted 60000000"));
    assert(cli.includes('-chainid "onyx-1"'));
    assert(cli.includes('-send "500000ugnot"'));

    const tickAfter = await client.fetchBoltTickAfter("BTC/USD", nowSec - 5);
    assert.equal(tickAfter.timestamp, nowSec - 4);
    assert.equal(tickAfter.mark_price, 4692000000000);

    const callWithSend = client.buildCallMessage({
      caller: "g1user",
      pkgPath: client.config.boltRealm!,
      func: "CommitOrder",
      args: ["BTC/USD", "LONG"],
      send: "250000ugnot",
    });
    assert.equal(callWithSend.value.send, "250000ugnot");
    assert.throws(() =>
      client.buildCallMessage({
        caller: "g1user",
        pkgPath: client.config.boltRealm!,
        func: "CommitOrder",
        args: [],
        send: "100;rm -rf /",
      })
    );

    const commitV2Msg = client.buildBoltV2CommitMessage({
      caller: "g1user",
      feedID: "BTC/USD",
      side: "LONG",
      sizeUSD: 100000000000n,
      leverageBps: 50000,
      acceptablePrice: 5050000000000n,
      send: "100000ugnot",
    });
    assert.equal(commitV2Msg.value.func, "CommitOrder");
    assert.equal(commitV2Msg.value.args[4], "5050000000000");

    const settleV2Msg = client.buildBoltV2SettleMessage({
      caller: "g1user",
      orderID: 7,
      packedObservations: tickAfter.packed_observations,
    });
    assert.equal(settleV2Msg.value.func, "SettleOrder");
    assert.deepEqual(settleV2Msg.value.args, ["7", tickAfter.packed_observations]);

    const batchAdena: AdenaProvider = {
      SwitchNetwork: async () => ({ code: 0, status: "success" }),
      GetAccount: async () => ({ data: { address: "g1user" } }),
      DoContract: async (params) => {
        assert.equal(params.messages.length, 2);
        assert.equal(params.messages[0].value.send, "100000ugnot");
        return { code: 0, status: "success", data: { hash: "TX_BATCH_2" } };
      },
    };
    const batchHash = await client.executeMessagesViaAdena({
      messages: [commitV2Msg, settleV2Msg],
      adena: batchAdena,
    });
    assert.equal(batchHash, "TX_BATCH_2");

    const badNetAdena: AdenaProvider = {
      SwitchNetwork: async () => ({ code: 4001, status: "failure", message: "Wrong network" }),
      GetAccount: async () => ({ data: { address: "g1user" } }),
      DoContract: async () => ({ code: 0, status: "success", data: { hash: "NEVER" } }),
    };
    await assert.rejects(
      () => client.executeMessagesViaAdena({ messages: [commitV2Msg], adena: badNetAdena }),
      /Wrong network/
    );
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test("BigInt fixed-point math helpers preserve precision past Number.MAX_SAFE_INTEGER", () => {
  assert.equal(formatFixedBigInt(3782500n, 8), "0.03782500");
  assert.equal(formatFixedBigInt(-150000000n, 8), "-1.50000000");
  assert.equal(parseFixedBigInt("95123.45", 8), 9512345000000n);
  assert.throws(() => parseFixedBigInt("1.123456789", 8), RangeError);

  assert.equal(scaleFixedBigInt(123456789n, 8, 6), 1234567n);
  assert.equal(scaleFixedBigInt(1500000n, 6, 18), 1500000000000000000n);

  const big = 90071992547409931234567n;
  assert.equal(mulDivBigInt(big, 10000n, 10000n), big);
  assert.equal(deviationBpsBigInt(100_00000000n, 105_00000000n), 500n);
});

test("verifyPriceBundle validates Ed25519 signatures and rejects tampering", async () => {
  const chainId = "onyx-1";
  const realmPath = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle";
  const nowSec = Math.floor(Date.now() / 1000);

  const signers = [0, 1, 2].map(() => crypto.generateKeyPairSync("ed25519"));
  const pubHexes = signers.map((kp) => {
    const spki = kp.publicKey.export({ format: "der", type: "spki" });
    return Buffer.from(spki).subarray(-32).toString("hex").toLowerCase();
  });

  const signObs = (idx: number, price: number, ts: number): SignedObservation => {
    const payload = encodeSigningPayload({
      chainId,
      realmPath,
      feedId: "BTC/USD",
      price,
      decimals: 8,
      timestamp: ts,
    });
    const digest = crypto.createHash("sha256").update(payload).digest();
    const sig = crypto.sign(null, digest, signers[idx].privateKey).toString("hex").toLowerCase();
    return {
      price,
      timestamp: ts,
      pub_key_hex: pubHexes[idx],
      signature_hex: sig,
    };
  };

  const validObs = [
    signObs(0, 95000_00000000, nowSec - 2),
    signObs(1, 95010_00000000, nowSec - 1),
    signObs(2, 95020_00000000, nowSec),
  ];

  const validBundle: PriceBundle = {
    feed_id: "BTC/USD",
    decimals: 8,
    median_price: 95010_00000000,
    median_timestamp: nowSec - 1,
    signer_count: 3,
    threshold: 3,
    quorum_met: true,
    observations: validObs,
    packed_observations: "unused-here",
  };

  const verified = await verifyPriceBundle(validBundle, {
    chainId,
    realmPath,
    expectedFeedId: "BTC/USD",
    allowedSigners: pubHexes,
    nowUnixSec: nowSec,
  });
  assert.equal(verified.medianPrice, 95010_00000000n);
  assert.equal(verified.validSigners.length, 3);

  await assert.rejects(
    () =>
      verifyPriceBundle(validBundle, {
        chainId,
        realmPath,
        expectedFeedId: "ETH/USD",
        nowUnixSec: nowSec,
      }),
    /mismatch/i
  );

  const tampered: PriceBundle = {
    ...validBundle,
    observations: [{ ...validObs[0], price: validObs[0].price + 1 }, validObs[1], validObs[2]],
  };
  await assert.rejects(
    () => verifyPriceBundle(tampered, { chainId, realmPath, nowUnixSec: nowSec }),
    /signature/i
  );

  const dup: PriceBundle = {
    ...validBundle,
    observations: [validObs[0], validObs[0], validObs[2]],
  };
  await assert.rejects(
    () => verifyPriceBundle(dup, { chainId, realmPath, nowUnixSec: nowSec }),
    /duplicate/i
  );

  const belowQuorum: PriceBundle = {
    ...validBundle,
    observations: [validObs[0], validObs[1]],
  };
  await assert.rejects(
    () => verifyPriceBundle(belowQuorum, { chainId, realmPath, minSigners: 3, nowUnixSec: nowSec }),
    /quorum/i
  );

  await assert.rejects(
    () =>
      verifyPriceBundle(validBundle, {
        chainId,
        realmPath,
        allowedSigners: pubHexes.slice(0, 2),
        nowUnixSec: nowSec,
      }),
    /unauthorized/i
  );
});
