import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { Transaction } from "ethers";
import { ROOT, createChain, createFan, deploy, attachContract, compile, snapshot } from "./chain.mjs";
import { executeCommand, isMutation, releaseDue, dueTickets } from "./commands.mjs";
import { openJournal } from "./journal.mjs";

const VERSION = 1;
const hash = value => createHash("sha256").update(value).digest("hex");
const failure = (status, message, cause) => Object.assign(Error(message, { cause }), { status });
const metadata = ctx => structuredClone({ address: ctx.address, startBlock: ctx.startBlock,
  deploymentId: ctx.deploymentId, catalog: ctx.catalog, fanIds: ctx.fanIds ?? [] });
const canonical = value => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(
    Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, canonical(value[key])]),
  );
  return value;
};
async function runtimeHash() {
  return hash(compile().evm.bytecode.object + await fs.readFile(path.join(ROOT, "package-lock.json"), "utf8")
    + await fs.readFile(path.join(ROOT, "hardhat.config.js"), "utf8"));
}
async function blocksSince(ctx, from) {
  const blocks = [];
  for (let number = from + 1; number <= await ctx.provider.getBlockNumber(); number++) {
    const block = await ctx.provider.getBlock(number, true);
    blocks.push({ number, timestamp: block.timestamp, transactions: await Promise.all(
      block.prefetchedTransactions.map(async tx => ({ raw: Transaction.from(tx).serialized,
        hash: tx.hash, status: (await ctx.provider.getTransactionReceipt(tx.hash)).status })),
    ) });
  }
  return blocks;
}
async function replay(ctx, records, initialBlock = 0) {
  for (const [index, block] of records.entries()) {
    if (block.number !== initialBlock + index + 1 || !Number.isSafeInteger(block.timestamp) ||
        !Array.isArray(block.transactions) || block.transactions.length > 1)
      throw Error("invalid block journal");
    await ctx.provider.send("evm_setNextBlockTimestamp", [block.timestamp]);
    if (!block.transactions.length) await ctx.provider.send("evm_mine", []);
    for (const tx of block.transactions) {
      if (Transaction.from(tx.raw).hash !== tx.hash) throw Error("transaction checksum mismatch");
      const actual = await ctx.provider.send("eth_sendRawTransaction", [tx.raw]);
      const receipt = await ctx.provider.getTransactionReceipt(actual);
      if (actual !== tx.hash || receipt.status !== tx.status || receipt.blockNumber !== block.number)
        throw Error("transaction replay did not match saved activity");
    }
  }
}

// Reads, deadlines and user commands share one queue. Transport body parsing and
// authentication remain outside it, so a slow request cannot freeze the app.
export function createApplication(ctx, { store = null, saved = null, ownsChain = false } = {}) {
  let queue = Promise.resolve(), closed = false, closing = false, journal = saved, broken = false;
  let timerPending = false;
  const serialize = work => {
    if (closing || closed) return Promise.reject(failure(503, "The application is shutting down. Try again after restarting."));
    const result = queue.then(() => {
      if (closed || broken) throw failure(503, "Activity is unavailable. Restart the application to recover saved activity.");
      return work();
    });
    queue = result.catch(() => {});
    return result;
  };
  const state = async () => ({ ...await snapshot(ctx), recovery: {
    persistent: Boolean(store), saved: Boolean(store),
  } });

  async function atomic(work, request) {
    const checkpoint = await ctx.provider.send("evm_snapshot", []);
    const before = metadata(ctx);
    const beforeRoles = [...ctx.roles], beforeSigners = { ...ctx.signers }, beforeAddresses = { ...ctx.addresses };
    const firstBlock = await ctx.provider.getBlockNumber();
    try {
      const latest = await ctx.provider.getBlock("latest");
      const wallTime = Math.floor(Date.now() / 1000);
      if (wallTime > latest.timestamp) {
        await ctx.provider.send("evm_setNextBlockTimestamp", [wallTime]);
        await ctx.provider.send("evm_mine", []);
      }
      const result = await work();
      await releaseDue(ctx);
      const current = await state();
      const blocks = await blocksSince(ctx, firstBlock);
      if (store) {
        if (blocks.length || request) {
          const next = { ...journal, deployment: metadata(ctx), blocks: [...journal.blocks, ...blocks],
            requests: request ? { ...journal.requests, [request.id]: {
              fingerprint: request.fingerprint, result,
            } } : journal.requests };
          try { await store.save(next); }
          catch (error) { throw failure(503, "Ticket activity could not be saved. The transaction was rolled back; retry when local storage is available.", error); }
          journal = next;
        }
      }
      // EDR exposes one-use rollback snapshots, not a delete-snapshot RPC.
      // Retire this checkpoint and replay only its new local blocks so repeated
      // operations do not retain an unbounded set of historical snapshots.
      if (!await ctx.provider.send("evm_revert", [checkpoint])) throw Error("checkpoint missing");
      await replay(ctx, blocks, firstBlock);
      return { ...result, state: current };
    } catch (error) {
      try {
        if (!await ctx.provider.send("evm_revert", [checkpoint])) throw Error("checkpoint missing");
        ctx.roles = beforeRoles; ctx.signers = beforeSigners; ctx.addresses = beforeAddresses;
        ctx.fanIds = before.fanIds;
        attachContract(ctx, before);
      } catch (rollbackError) {
        broken = true;
        throw failure(503, "Activity could not be restored. Restart the application before continuing.", rollbackError);
      }
      throw error;
    }
  }
  const sweep = async (includeState = true) => (await dueTickets(ctx)).length
    ? atomic(async () => ({})) : includeState ? { state: await state() } : {};
  const app = {
    ctx,
    getState: () => serialize(async () => (await sweep()).state),
    execute: command => serialize(async () => {
      if (!command || typeof command !== "object" || Array.isArray(command)) throw failure(400, "A command object is required");
      if (!isMutation(command)) {
        if (command.deploymentId !== undefined && command.deploymentId !== ctx.deploymentId)
          throw failure(409, "Preview changed. Review current tickets before trying again.");
        await sweep(false);
        return executeCommand(ctx, command);
      }
      let request;
      if (command.requestId !== undefined || store) {
        if (typeof command.requestId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(command.requestId))
          throw failure(400, "A valid requestId is required for changes");
        const { requestId, ...payload } = command;
        request = { id: requestId, fingerprint: hash(JSON.stringify(canonical(payload))) };
        const previous = journal && Object.hasOwn(journal.requests, request.id) ? journal.requests[request.id] : null;
        if (previous) {
          if (previous.fingerprint !== request.fingerprint)
            throw failure(409, "This requestId was already used for another request");
          return { ...previous.result, replayed: true, state: (await sweep()).state };
        }
      }
      if (command.deploymentId !== undefined && command.deploymentId !== ctx.deploymentId)
        throw failure(409, "Preview changed. Review current tickets before trying again.");
      await sweep(false);
      return atomic(() => executeCommand(ctx, command), request);
    }),
    ensureFan: id => serialize(async () => {
      if (ctx.fanIds?.includes(id)) return `user_${id}`;
      await atomic(async () => { await createFan(ctx, id); return {}; });
      return `user_${id}`;
    }),
    runDue: () => serialize(() => sweep(false)),
    async close() {
      if (closed || closing) return;
      closing = true;
      clearInterval(timer);
      await queue;
      closed = true;
      if (ownsChain) await ctx.close();
      await store?.close();
    },
  };
  const timer = setInterval(() => {
    if (timerPending || closed) return;
    timerPending = true;
    app.runDue().catch(error => console.error("Scheduled settlement:", error.message))
      .finally(() => { timerPending = false; });
  }, 30_000);
  timer.unref();
  return app;
}

export async function openApplication({ dataDir = path.join(ROOT, ".local-data"), beforeCommit } = {}) {
  const store = await openJournal(path.resolve(dataDir), { beforeCommit });
  let ctx;
  try {
    let saved = await store.load();
    const runtime = await runtimeHash();
    if (saved && (saved.version !== VERSION || saved.runtime !== runtime || !Array.isArray(saved.blocks)
      || !saved.deployment || !saved.requests || typeof saved.requests !== "object" || Array.isArray(saved.requests)))
      throw Error("Cannot recover saved activity: this file is incompatible with the installed application. The saved file was not changed.");
    const genesis = saved?.genesis ?? new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
    ctx = await createChain({ initialDate: genesis });
    if (saved) {
      try {
        await replay(ctx, saved.blocks);
        for (const id of saved.deployment.fanIds ?? []) await createFan(ctx, id, { fund: false });
        attachContract(ctx, saved.deployment);
        if ((await ctx.contract.deploymentId()) !== ctx.deploymentId) throw Error("deployment identity mismatch");
      } catch (error) { throw Error(`Cannot recover saved activity: ${error.message}. The saved file was not changed.`); }
    } else {
      await deploy(ctx);
      saved = { version: VERSION, runtime, genesis, deployment: metadata(ctx),
        blocks: await blocksSince(ctx, 0), requests: {} };
      await store.save(saved);
    }
    const app = createApplication(ctx, { store, saved, ownsChain: true });
    try { await app.runDue(); }
    catch (error) { await app.close(); throw error; }
    return app;
  } catch (error) {
    await ctx?.close().catch(() => {});
    await store.close();
    throw error;
  }
}
