import { choices, connectRun, deliver, extraFile } from "./fork-loose-fixture.ts";
import { forkOffline } from "./fork-loose-recipient.ts";
import { hex } from "./hand.ts";
import { exportWith } from "./reuse-fixture.ts";

const told = (x: ReturnType<typeof exportWith>) => {
  if (!x.r.ok) throw new Error("unavailable");
  return { file: hex(x.r.bytes), digest: hex(x.r.digest), positions: x.r.positions, asked: x.asked, meter: x.meter.toJSON() };
};
const sender = exportWith(connectRun().record);
if (!sender.r.ok) throw new Error("unavailable");
const [e, s] = [extraFile("E"), extraFile("S")];
const fork = forkOffline(deliver(sender.r.bytes, [["from-E", e], ["from-S", s]]), choices());
if (fork.record === null) throw new Error(`Loose: ${fork.stage} ${fork.reason}`);
process.stdout.write(`${JSON.stringify({
  connect: told(sender), loose: told(exportWith(fork.record)), E: hex(e), S: hex(s), blocked: (globalThis as { blockedReads?: string[] }).blockedReads,
})}\n`);
