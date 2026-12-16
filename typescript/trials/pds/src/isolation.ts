// The fail-closed network check that inner.ts runs before it starts any service.
//
// It reads the process's own network namespace: /proc/self/net/dev lists every interface, up or
// down; os.networkInterfaces lists those that are up with an address; /proc/self/net/route and
// /proc/self/net/ipv6_route list the routes. /sys/class/net is not used: without a new mount
// namespace it shows the host's interfaces. The check passes only when loopback is the sole
// interface, it is up with 127.0.0.1, no IPv4 route exists outside the local table and every IPv6
// route uses loopback. Only then does it try one TCP connection to 192.0.2.1 (TEST-NET-1, never
// routed) and require ENETUNREACH. Any read error or other answer fails the check.

import { readFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";

export interface Isolation {
  readonly ok: boolean;
  readonly interfaces: readonly string[];
  readonly up: readonly string[];
  readonly ipv4Routes: number;
  readonly ipv6RoutesOffLoopback: number;
  readonly probe: string;
  readonly pid: number;
  readonly reason: string | null;
}

function lines(path: string): string[] {
  return readFileSync(path, "utf8").split("\n").filter((line) => line.trim() !== "");
}

function probe(): Promise<string> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "192.0.2.1", port: 9, timeout: 2000 });
    socket.once("connect", () => {
      socket.destroy();
      resolve("connected");
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve("timeout");
    });
    socket.once("error", (error: NodeJS.ErrnoException) => resolve(error.code ?? "error"));
  });
}

export async function checkIsolation(): Promise<Isolation> {
  const pid = process.pid;
  let interfaces: string[] = [];
  let up: string[] = [];
  let ipv4Routes = -1;
  let ipv6RoutesOffLoopback = -1;
  const result = (reason: string | null, probed = "not run"): Isolation => ({
    ok: reason === null,
    interfaces,
    up,
    ipv4Routes,
    ipv6RoutesOffLoopback,
    probe: probed,
    pid,
    reason,
  });
  try {
    interfaces = lines("/proc/self/net/dev")
      .slice(2)
      .map((line) => line.split(":")[0]!.trim())
      .sort();
    const addresses = os.networkInterfaces();
    up = Object.keys(addresses).sort();
    ipv4Routes = lines("/proc/self/net/route").length - 1;
    ipv6RoutesOffLoopback = lines("/proc/self/net/ipv6_route").filter((line) => line.trim().split(/\s+/).at(-1) !== "lo").length;
    if (interfaces.length !== 1 || interfaces[0] !== "lo") return result("an interface other than loopback exists");
    if (up.length !== 1 || up[0] !== "lo") return result("loopback is not the only interface that is up");
    if (!(addresses["lo"] ?? []).some((entry) => entry.address === "127.0.0.1")) return result("loopback has no 127.0.0.1");
    if (ipv4Routes !== 0) return result("an IPv4 route exists");
    if (ipv6RoutesOffLoopback !== 0) return result("an IPv6 route leaves loopback");
  } catch {
    return result("the namespace could not be read");
  }
  const probed = await probe();
  if (probed !== "ENETUNREACH") return result("an outside address did not fail as unreachable", probed);
  return result(null, probed);
}
