// Keep public entry points and the offline exercise in sync with the checkout.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

test("the guide names each public entry point", () => {
  const pkg = JSON.parse(read("typescript/package.json"));
  const guide = read("typescript/README.md");
  for (const entry of Object.keys(pkg.exports)) {
    assert.ok(guide.includes("`" + entry.slice(2) + "`"), entry);
  }
});

test("the site and README offer the same local exercise and reachable destinations", () => {
  const home = read("docs/index.html");
  const commands = home.match(/<pre><code>([^<]+)<\/code><\/pre>/)?.[1];
  assert.ok(commands && read("README.md").includes(commands));
  for (const page of ["index", "tour", "playground", "demo"]) {
    const html = read("docs/" + page + ".html");
    for (const [, href] of html.matchAll(/(?:href="|url=)([^"]+)"/g)) {
      const path = href!.replace(/^https:\/\/github\.com\/bombadil-labs\/rhizomatic\/(?:tree|blob)\/main\//, "");
      if (path.startsWith("https:")) continue;
      const url = new URL(path, path === href ? new URL("docs/index.html", root) : root);
      assert.ok(existsSync(url), href);
      if (url.hash) assert.ok(home.includes('id="' + url.hash.slice(1) + '"'), href);
    }
  }
});
