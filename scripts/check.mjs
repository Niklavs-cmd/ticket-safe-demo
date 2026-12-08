import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compile } from "../server/chain.mjs";
for (const dir of ["server", "test", "scripts", "web"])
  for (const f of readdirSync(dir).filter((f) => /\.(mjs|js)$/.test(f))) {
    const r = spawnSync(process.execPath, ["--check", `${dir}/${f}`], {
      stdio: "inherit",
    });
    if (r.status) process.exit(r.status);
  }
const c = compile();
console.log(
  `JavaScript syntax and Solidity compilation passed (${c.evm.bytecode.object.length / 2} bytes of creation bytecode).`,
);
