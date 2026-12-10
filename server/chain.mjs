import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import solc from "solc";
import { network } from "hardhat";
import {
  BrowserProvider,
  Contract,
  ContractFactory,
  HDNodeWallet,
  formatUnits,
  parseEther,
  parseUnits,
} from "ethers";
import { sampleEventsFor, validateEventMetadata } from "./catalog.mjs";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const UNIT = 10n ** 15n; // 1 DEMO credit = 0.001 local test ETH, never fiat.
export const units = (value) => {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(String(value)))
    throw Error("Use a positive amount with at most 2 decimals");
  const wei = parseEther(String(value)) / 1000n;
  if (wei <= 0n) throw Error("Amount must be positive");
  return wei;
};
export const displayUnits = (value) => formatUnits(value, 15);
export const entryTypes = {
  Entry: [
    { name: "ticketId", type: "uint256" },
    { name: "owner", type: "address" },
    { name: "gate", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "deploymentId", type: "bytes32" },
  ],
};

let compiled;
export function compile() {
  if (compiled) return compiled;
  const source = fs.readFileSync(
    path.join(ROOT, "contracts/TicketSafe.sol"),
    "utf8",
  );
  const result = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources: { "TicketSafe.sol": { content: source } },
        settings: {
          optimizer: { enabled: true, runs: 200 },
          evmVersion: "cancun",
          outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
        },
      }),
      {
        import: (name) => {
          if (!name.startsWith("@openzeppelin/contracts/"))
            return { error: "Unsupported import" };
          return {
            contents: fs.readFileSync(
              path.join(ROOT, "node_modules", name),
              "utf8",
            ),
          };
        },
      },
    ),
  );
  const errors = (result.errors ?? []).filter((e) => e.severity === "error");
  if (errors.length)
    throw Error(errors.map((e) => e.formattedMessage).join("\n"));
  compiled = result.contracts["TicketSafe.sol"].TicketSafe;
  return compiled;
}

export async function createChain({ initialDate } = {}) {
  const connection = await network.create({
    network: "default",
    ...(initialDate ? { override: { initialDate } } : {}),
  });
  const provider = new BrowserProvider(connection.provider, undefined, {
    cacheTimeout: -1,
  });
  provider.pollingInterval = 30;
  const roles = ["organizer", "alice", "bob", "gate", "charlie"];
  const signers = Object.fromEntries(
    await Promise.all(
      roles.map(async (r, i) => [r, await provider.getSigner(i)]),
    ),
  );
  const addresses = Object.fromEntries(
    await Promise.all(
      roles.map(async (r) => [r, await signers[r].getAddress()]),
    ),
  );
  const ctx = {
    connection,
    provider,
    signers,
    addresses,
    roles,
    contract: null,
    startBlock: 0,
    catalog: {},
    fanIds: [],
  };
  ctx.close = async () => {
    provider.destroy();
    await connection.close();
  };
  return ctx;
}

export async function createFan(ctx, id, { fund = true } = {}) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147482647)
    throw Error("Invalid customer ID");
  const role = `user_${id}`;
  if (ctx.signers[role]) return role;
  // Public development mnemonic: these wallets are for local test funds only.
  const signer = HDNodeWallet.fromPhrase(
    "test test test test test test test test test test test junk",
    undefined,
    `m/44'/60'/0'/0/${1000 + id}`,
  ).connect(ctx.provider);
  const address = await signer.getAddress();
  if (fund)
    await (await ctx.signers.organizer.sendTransaction({
      to: address, value: parseEther("10"),
    })).wait();
  ctx.signers[role] = signer;
  ctx.addresses[role] = address;
  ctx.roles.push(role);
  ctx.fanIds.push(id);
  return role;
}

export function attachContract(ctx, { address, startBlock, deploymentId, catalog }) {
  ctx.contract = new Contract(address, compile().abi, ctx.signers.organizer);
  ctx.address = address;
  ctx.startBlock = startBlock;
  ctx.deploymentId = deploymentId;
  ctx.catalog = catalog;
  return ctx;
}

export async function deploy(ctx, seed = true) {
  const artifact = compile();
  const instance = "0x" + randomBytes(32).toString("hex");
  ctx.contract = await new ContractFactory(
    artifact.abi,
    artifact.evm.bytecode.object,
    ctx.signers.organizer,
  ).deploy(ctx.addresses.gate, instance);
  const receipt = await ctx.contract.deploymentTransaction().wait();
  ctx.startBlock = receipt.blockNumber;
  ctx.address = await ctx.contract.getAddress();
  ctx.deploymentId = instance;
  ctx.catalog = {};
  if (seed) {
    const now = Math.max((await ctx.provider.getBlock("latest")).timestamp, Math.floor(Date.now() / 1000));
    for (const [index, event] of sampleEventsFor(now).entries()) {
      await (await ctx.contract.createEvent(
        event.name, units(event.faceValue), event.feeBps, event.capacity,
        event.startsAt, event.endsAt,
      )).wait();
      ctx.catalog[index + 1] = validateEventMetadata(event);
    }
    for (const [event, role] of [
      [1, "alice"],
      [1, "alice"],
      [2, "alice"],
      [2, "bob"],
      [3, "alice"],
      [3, "bob"],
    ])
      await (await ctx.contract.issue(event, ctx.addresses[role])).wait();
    for (const [id, price] of [
      [1, "80"],
      [3, "55"],
      [5, "35"],
    ])
      await (
        await ctx.contract.connect(ctx.signers.alice).list(id, units(price))
      ).wait();
  }
  return ctx;
}

export async function signEntry(ctx, role, id, overrides = {}) {
  const t = await ctx.contract.tickets(id);
  const latest = await ctx.provider.getBlock("latest");
  const event = await ctx.contract.events(t.eventId);
  const now = Math.max(latest.timestamp, Math.floor(Date.now() / 1000));
  if (now >= Number(event.endsAt)) throw Error("Event has ended");
  const value = {
    ticketId: BigInt(id),
    owner: t.owner,
    gate: ctx.addresses.gate,
    nonce: t.nonce,
    deadline: BigInt(Math.min(now + 180, Number(event.endsAt))),
    deploymentId: ctx.deploymentId,
    ...overrides,
  };
  const domain = {
    name: "TicketSafe",
    version: "1",
    chainId: 31337,
    verifyingContract: ctx.address,
  };
  const signature = await ctx.signers[role].signTypedData(
    domain,
    entryTypes,
    value,
  );
  return {
    ticketId: Number(id),
    deadline: Number(value.deadline),
    signature,
    contract: ctx.address,
    deploymentId: ctx.deploymentId,
  };
}

export async function snapshot(ctx) {
  const latestBlock = await ctx.provider.getBlock("latest");
  const now = Math.max(latestBlock.timestamp, Math.floor(Date.now() / 1000));
  const roleFor = (address) =>
    ctx.roles.find((r) => ctx.addresses[r] === address) ?? "external";
  const count = Number(await ctx.contract.ticketCount());
  const eventCount = Number(await ctx.contract.eventCount());
  const events = await Promise.all(
    Array.from({ length: eventCount }, async (_, i) => {
      const e = await ctx.contract.events(i + 1);
      const details = ctx.catalog[i + 1];
      if (!details) throw Error(`Event ${i + 1} is missing catalog details`);
      return {
        ...details,
        id: i + 1,
        name: e.name,
        faceValue: displayUnits(e.faceValue),
        feePercent: Number(e.feeBps) / 100,
        capacity: Number(e.capacity),
        issued: Number(e.issued),
        startsAt: Number(e.startsAt),
        endsAt: Number(e.endsAt),
        claimDeadline: Number(e.endsAt) + 86400,
      };
    }),
  );
  const tickets = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const t = await ctx.contract.tickets(i + 1);
      const claim = await ctx.contract.claims(i + 1);
      const purchaseCount = Number(await ctx.contract.purchaseCount(i + 1));
      const purchaseStatus = t.voided
        ? "refunded"
        : t.settled
          ? "released"
          : "held";
      const purchases = await Promise.all(
        Array.from({ length: purchaseCount }, async (_, j) => {
          const p = await ctx.contract.purchaseAt(i + 1, j);
          return {
            sellerRole: roleFor(p.seller),
            buyerRole: roleFor(p.buyer),
            amount: displayUnits(p.amount),
            fee: displayUnits(p.fee),
            status: purchaseStatus,
          };
        }),
      );
      const latest = purchases.at(-1);
      const claimStatus = ["none", "pending", "rejected", "approved"][
        Number(claim.status)
      ];
      return {
        id: i + 1,
        eventId: Number(t.eventId),
        owner: t.owner,
        ownerRole: roleFor(t.owner),
        price: displayUnits(t.price),
        revision: Number(t.revision),
        nonce: Number(t.nonce),
        used: t.used,
        voided: t.voided,
        settled: t.settled,
        settlementReason: t.voided ? "refund" : t.used ? "admission" : t.settled ? "event_ended" : null,
        eventEnd: events[Number(t.eventId) - 1].endsAt,
        claimDeadline: events[Number(t.eventId) - 1].claimDeadline,
        provenance: t.sellerSubmitted ? "seller_submitted" : "sample_issued",
        claimStatus,
        claimReason: [null, "entry_refused", "event_cancelled", "other"][
          Number(claim.reason)
        ],
        protectionStatus: t.voided
          ? "refunded"
          : t.settled
            ? "released"
            : claimStatus === "pending"
              ? "under_review"
              : latest
                ? "held"
                : "not_purchased",
        escrow: latest
          ? {
              amount: latest.amount,
              fee: latest.fee,
              sellerRole: latest.sellerRole,
              buyerRole: latest.buyerRole,
              totalHeld: displayUnits(await ctx.contract.heldAmount(i + 1)),
              purchaseCount,
            }
          : null,
        purchases,
      };
    }),
  );
  const accounts = await Promise.all(
    ctx.roles.map(async (role) => ({
      role,
      address: ctx.addresses[role],
      balance: displayUnits(await ctx.provider.getBalance(ctx.addresses[role])),
      credits: displayUnits(await ctx.contract.credits(ctx.addresses[role])),
      pendingSales: displayUnits(
        tickets
          .flatMap((t) => t.purchases)
          .filter((p) => p.status === "held" && p.sellerRole === role)
          .reduce(
            (total, p) =>
              total + parseUnits(p.amount, 15) - parseUnits(p.fee, 15),
            0n,
          ),
      ),
      pendingPurchases: displayUnits(
        tickets
          .flatMap((t) => t.purchases)
          .filter((p) => p.status === "held" && p.buyerRole === role)
          .reduce((total, p) => total + parseUnits(p.amount, 15), 0n),
      ),
    })),
  );
  const logs = await ctx.contract.queryFilter("*", ctx.startBlock, "latest");
  const activity = logs
    .filter((l) => l.fragment)
    .reverse()
    .map((l) => ({
      type: l.fragment.name,
      hash: l.transactionHash,
      block: l.blockNumber,
      args: Object.fromEntries(
        l.fragment.inputs.map((input, i) => [input.name, String(l.args[i])]),
      ),
    }));
  return {
    chainId: 31337,
    now,
    block: await ctx.provider.getBlockNumber(),
    contract: ctx.address,
    deploymentId: ctx.deploymentId,
    events,
    tickets,
    accounts,
    activity,
  };
}
