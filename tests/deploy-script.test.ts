import { afterAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "deploy-"));
afterAll(() => rmSync(root, { recursive: true }));

// A copy of the script with docker, ssh and curl replaced by stubs that only log.
mkdirSync(join(root, "bin"));
mkdirSync(join(root, "deploy"));
copyFileSync(join(import.meta.dir, "../deploy/push-to-vps.sh"), join(root, "deploy/push-to-vps.sh"));
writeFileSync(join(root, "deploy/vps.env"), "VPS_HOST=vps.invalid\nVPS_USER=u\nVPS_PASS=p\n");

const record = `call="$(basename "$0") $*"; echo "$call" >> "$LOG"; [[ -n "$FAIL_ON" && "$call" == *"$FAIL_ON"* ]] && exit 1`;
const stubs = {
  docker: `${record}\n[[ "$*" == *"ContainerSpec.Image"* ]] && printf 'be:old\\nfe:old\\n'\n[[ "$*" == *"ContainerSpec.Env"* ]] && echo INTERNAL_API_TOKEN=t\n[[ "$*" == "service ls" ]] && echo otakudesu\nexit 0`,
  curl: `${record}\nexit 0`,
  sleep: "exit 0",
  gunzip: "exit 0",
  scp: "exit 0",
  // `ssh … <command>` runs the remote command here, against the same stubs.
  ssh: `[[ "$*" == *"-O exit"* ]] && exit 0\nexec bash -c "\${@: -1}"`,
};
for (const [name, body] of Object.entries(stubs)) {
  writeFileSync(join(root, "bin", name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
}

let runs = 0;
function deploy(failOn = "") {
  const log = join(root, `calls-${runs++}.log`);
  const { exitCode } = Bun.spawnSync(["bash", join(root, "deploy/push-to-vps.sh")], {
    env: { PATH: `${root}/bin:/usr/bin:/bin`, RELEASE_TAG: "new", FAIL_ON: failOn, LOG: log },
  });
  const calls = readFileSync(log, "utf8").split("\n");
  return { exitCode, at: (text: string) => calls.findIndex((call) => call.includes(text)) };
}

describe("deploy script", () => {
  test("the backend is live and healthy before the frontend is built", () => {
    const { exitCode, at } = deploy();
    expect(exitCode).toBe(0);
    const order = [
      at("-t otakudesu-be:new"),
      at("service update --image otakudesu-be:new"),
      at("/api/health"),
      at("--no-cache-filter builder"),
      at("service update --image otakudesu-fe:new"),
      at("image rm be:old"),
      at("image rm fe:old"),
    ];
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test.each([
    ["backend build", "-t otakudesu-be:new"],
    ["backend update", "service update --image otakudesu-be:new"],
    ["backend health", "/api/health"],
  ])("a failed %s stops before the frontend and removes nothing", (_, failOn) => {
    const { exitCode, at } = deploy(failOn);
    expect(exitCode).not.toBe(0);
    expect(at("-t otakudesu-fe:new")).toBe(-1);
    expect(at("image rm")).toBe(-1);
  });

  test.each([
    ["build", "-t otakudesu-fe:new"],
    ["update", "service update --image otakudesu-fe:new"],
  ])("a failed frontend %s keeps the old images", (_, failOn) => {
    const { exitCode, at } = deploy(failOn);
    expect(exitCode).not.toBe(0);
    expect(at("image rm")).toBe(-1);
  });
});
