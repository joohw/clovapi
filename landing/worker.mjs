const root = "https://downloads.clovapi.com/clovapi";
const headers = { "Cache-Control": "no-store" };

const worker = {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/download/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const target = /^\/download\/(windows|darwin|linux)-(amd64|arm64)$/.exec(path);
    if (!target && path !== "/download/checksums") {
      return new Response("Unknown download", { status: 404, headers });
    }

    let tag;
    try {
      const response = await fetch(root + "/latest.txt", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) tag = (await response.text()).trim();
    } catch {
      // A failed lookup and an invalid marker are both unavailable releases.
    }
    if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
      return new Response("Release temporarily unavailable", { status: 503, headers });
    }
    let file = "checksums.txt";
    if (target) {
      const [, os, arch] = target;
      const ext = { windows: "_setup.exe", darwin: ".dmg", linux: ".tar.gz" }[os];
      file = `clovapi_${tag.slice(1)}_${os}_${arch}${ext}`;
    }
    return new Response(null, {
      status: 302,
      headers: { ...headers, Location: `${root}/${tag}/${file}` },
    });
  },
};

export default worker;
