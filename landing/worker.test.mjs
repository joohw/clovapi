import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.mjs";

test("download links follow the verified R2 marker on each click", async (t) => {
  const root = "https://downloads.clovapi.com/clovapi";
  let marker = "v0.2.30\n";
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(marker));
  const request = path => worker.fetch(new Request("https://clovapi.com/download/" + path), {});
  assert.equal((await request("other")).status, 404);
  assert.equal(fetch.mock.callCount(), 0);
  for (const arch of ["amd64", "arm64"]) {
    for (const [os, ext] of [["windows", "_setup.exe"], ["darwin", ".dmg"], ["linux", ".tar.gz"]]) {
      const r = await request(os + "-" + arch);
      assert.equal(r.status, 302);
      assert.equal(r.headers.get("cache-control"), "no-store");
      assert.equal(r.headers.get("location"), `${root}/v0.2.30/clovapi_0.2.30_${os}_${arch}${ext}`);
    }
  }
  assert.equal(fetch.mock.calls[0].arguments[0], root + "/latest.txt");
  marker = "v1.0.0";
  assert.equal((await request("checksums")).headers.get("location"), root + "/v1.0.0/checksums.txt");
  marker = "../other";
  assert.equal((await request("windows-amd64")).status, 503);
  fetch.mock.mockImplementation(async () => new Response("", {status: 503}));
  assert.equal((await request("darwin-arm64")).status, 503);
});
