const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function loadTsModule(relPath, dependencies = {}) {
  const sourcePath = path.join(__dirname, relPath);
  const { outputText } = ts.transpileModule(fs.readFileSync(sourcePath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const context = {
    exports: {},
    module: { exports: {} },
    require(name) {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  };
  context.module.exports = context.exports;
  vm.runInNewContext(outputText, context, { filename: sourcePath });
  return context.module.exports;
}

const constants = loadTsModule("ui/src/lib/constants.ts");
const helpers = loadTsModule("ui/src/lib/helpers.ts", {
  "./constants": constants,
  "./i18n": {
    adapterMessageKey: () => ({ label: "", description: "" }),
    displayVendorName: (name) => name,
    formatSubscriptionSummary: (summary) => summary,
    t: (key) => key,
  },
});
const logFormat = loadTsModule("ui/src/lib/proxy-log-format.ts", {
  "./i18n": { t: (key) => key },
});

test("providerSlug matches Go provider.Slug rules", () => {
  assert.equal(helpers.providerSlug("Custom API"), "custom");
  assert.equal(helpers.providerSlug("Ollama"), "ollama");
  assert.equal(helpers.providerSlug("Codex Subscription"), "codex");
  assert.equal(helpers.providerSlug("Claude Subscription"), "claude-code");
  assert.equal(helpers.providerSlug("DeepSeek"), "deepseek");
  assert.equal(helpers.providerSlug("OpenAI"), "openai");
  assert.equal(helpers.providerSlug("Google Gemini"), "google-gemini");
  assert.equal(helpers.providerSlug("Kimi (Moonshot)"), "kimi-moonshot");
  assert.equal(helpers.providerSlug("my_provider.v2"), "my_provider.v2");
  assert.equal(helpers.providerSlug("  ---  "), "");
});

test("providerIdForVendor resolves subscription, local, and named API vendors", () => {
  assert.equal(
    helpers.providerIdForVendor({
      name: "Anything",
      kind: "api",
      subscriptionProviderId: "codex",
    }),
    "codex",
  );
  assert.equal(
    helpers.providerIdForVendor({
      name: "Ollama",
      kind: "local",
      localProvider: "ollama",
    }),
    "ollama",
  );
  assert.equal(
    helpers.providerIdForVendor({
      name: "Local Runtime",
      kind: "local",
      localProvider: "",
    }),
    "ollama",
  );
  assert.equal(
    helpers.providerIdForVendor({
      name: "Custom API",
      kind: "api",
    }),
    "custom",
  );
  assert.equal(
    helpers.providerIdForVendor({
      name: "DeepSeek",
      kind: "api",
    }),
    "deepseek",
  );
  assert.equal(
    helpers.providerIdForVendor({
      name: "OpenRouter",
      kind: "api",
    }),
    "openrouter",
  );
});

test("managedVendorList keeps builtins and includes named API providers", () => {
  const list = helpers.managedVendorList([
    { name: "DeepSeek", kind: "api", baseUrl: "https://api.deepseek.com/v1", models: [] },
    { name: "__internal_stub__", kind: "api", models: [] },
  ]);
  const names = Array.from(list, (v) => v.name);
  assert.deepEqual(names, [
    "Claude Subscription",
    "Codex Subscription",
    "Ollama",
    "Custom API",
    "DeepSeek",
  ]);
});

test("buildProxyIngressBaseURL and buildUnifiedGatewayBaseURL format unified and scoped endpoints", () => {
  assert.equal(helpers.buildProxyIngressBaseURL(27483, "", "0.0.0.0"), "http://127.0.0.1:27483/v1");
  assert.equal(helpers.buildProxyIngressBaseURL(27483, "deepseek", "0.0.0.0"), "http://127.0.0.1:27483/deepseek/v1");
  assert.equal(helpers.buildUnifiedGatewayBaseURL(27483, "0.0.0.0"), "http://127.0.0.1:27483/v1");
  assert.equal(helpers.buildUnifiedGatewayBaseURL(27483, "127.0.0.1", "chat"), "http://127.0.0.1:27483/v1");
  assert.equal(helpers.buildUnifiedGatewayBaseURL(27483, "127.0.0.1", "responses"), "http://127.0.0.1:27483/v1");
  assert.equal(helpers.buildUnifiedGatewayBaseURL(27483, "127.0.0.1", "message"), "http://127.0.0.1:27483");
  assert.equal(helpers.buildUnifiedGatewayBaseURL(27483, "127.0.0.1", "gemini"), "http://127.0.0.1:27483");
  assert.equal(helpers.buildUnifiedModelId("deepseek", "deepseek-chat"), "deepseek/deepseek-chat");
});

test("proxyLogVendorName reads unified route providerId before falling back to scoped URL", () => {
  assert.equal(
    logFormat.proxyLogVendorName({
      route: { providerId: "deepseek" },
      request: { url: "/v1/chat/completions" },
    }),
    "deepseek",
  );
  assert.equal(
    logFormat.proxyLogVendorName({
      request: { url: "/v1/chat/completions" },
    }),
    "",
  );
  assert.equal(
    logFormat.proxyLogVendorName({
      request: { url: "/codex/v1/responses" },
    }),
    "codex",
  );
});

test("api-presets.template.json includes custom and all 12 core API presets", () => {
  const raw = fs.readFileSync(path.join(__dirname, "preset/api-presets.template.json"), "utf8");
  const parsed = JSON.parse(raw);
  const ids = parsed.presets.map((p) => p.id);
  const expected = [
    "custom",
    "openai",
    "anthropic",
    "gemini",
    "deepseek",
    "kimi",
    "glm",
    "ark",
    "qwen",
    "openrouter",
    "siliconflow",
    "groq",
    "xai",
  ];
  for (const id of expected) {
    assert.ok(ids.includes(id), `Missing preset: ${id}`);
  }
  for (const preset of parsed.presets) {
    if (preset.id !== "custom") {
      assert.equal(helpers.providerSlug(preset.apiName), preset.id);
      assert.ok(preset.baseUrl, `Missing baseUrl for ${preset.id}`);
    }
  }
});
