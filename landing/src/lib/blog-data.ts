import { GUIDE_SLUGS } from "@/lib/guides-data";

export type BlogPostDef = {
  slug: string;
  priority: number;
  kind: "blog" | "guide";
};

export const BLOG_POSTS: BlogPostDef[] = [
  { slug: "low-cost-hybrid-model-stack-for-indie-devs", priority: 0.84, kind: "blog" },
  { slug: "migrate-new-laptop-5-minute-ai-setup", priority: 0.83, kind: "blog" },
  { slug: "keep-api-keys-local-without-cloud-relays", priority: 0.82, kind: "blog" },
  { slug: "share-local-gateway-with-remote-linux-ssh-tunnel", priority: 0.83, kind: "blog" },
  { slug: "preserve-thinking-and-reasoning-across-protocols", priority: 0.82, kind: "blog" },
  { slug: "zero-downtime-fallback-chain-for-long-agent-runs", priority: 0.84, kind: "blog" },
  { slug: "grok-3-xai-and-qwen3-coder-in-coding-agents", priority: 0.83, kind: "blog" },
  { slug: "cursor-windsurf-zed-local-model-gateway", priority: 0.84, kind: "blog" },
  { slug: "per-provider-http-socks5-proxy-routing-recipes", priority: 0.83, kind: "blog" },
  { slug: "web-console-and-desktop-app-quick-start-guide", priority: 0.82, kind: "blog" },
  { slug: "export-call-logs-jsonl-for-token-audit-and-evals", priority: 0.81, kind: "blog" },
  { slug: "debug-claude-code-tool-calls-and-slow-responses", priority: 0.84, kind: "blog" },
  { slug: "official-12-vendor-apis-setup-guide", priority: 0.84, kind: "blog" },
  { slug: "anthropic-and-google-genai-sdk-multi-provider", priority: 0.82, kind: "blog" },
  { slug: "openai-python-typescript-sdk-multi-provider", priority: 0.83, kind: "blog" },
  { slug: "openrouter-siliconflow-groq-nvidia-nim-guide", priority: 0.83, kind: "blog" },
  { slug: "connect-lan-vllm-sglang-and-custom-endpoints", priority: 0.82, kind: "blog" },
  { slug: "check-deepseek-openrouter-coding-plan-quota-in-one-place", priority: 0.82, kind: "blog" },
  { slug: "multi-account-claude-codex-subscription-switching", priority: 0.83, kind: "blog" },
  { slug: "fix-404-v1-v1-and-protocol-mismatch-errors", priority: 0.84, kind: "blog" },
  { slug: "fix-claude-code-codex-502-clash-surge-proxy", priority: 0.84, kind: "blog" },
  { slug: "cline-roo-code-cherry-studio-unified-api", priority: 0.83, kind: "blog" },
  { slug: "gemini-cli-and-gemini-4-neon-gateway", priority: 0.84, kind: "blog" },
  { slug: "openclaw-hermes-opencode-local-gateway", priority: 0.84, kind: "blog" },
  { slug: "provider-model-routing-and-failover", priority: 0.82, kind: "blog" },
  { slug: "auto-scan-local-cli-credentials", priority: 0.82, kind: "blog" },
  { slug: "local-ollama-and-lm-studio-gateway", priority: 0.82, kind: "blog" },
  { slug: "coding-plan-presets-in-one-gateway", priority: 0.82, kind: "blog" },
  { slug: "connect-codex-cli-and-responses-api", priority: 0.82, kind: "blog" },
  { slug: "connect-claude-code-to-clovapi", priority: 0.82, kind: "blog" },
  { slug: "cc-switch-magpie-local-gateway-comparison", priority: 0.84, kind: "blog" },
  { slug: "how-to-use-gemini-4-carbon-and-hydrogen", priority: 0.85, kind: "blog" },
  { slug: "codex-subscription-to-local-api", priority: 0.85, kind: "blog" },
  { slug: "local-model-api-proxy", priority: 0.82, kind: "blog" },
  { slug: "debug-local-model-api-calls", priority: 0.78, kind: "blog" },
  ...GUIDE_SLUGS.map((slug, index) => ({
    slug,
    priority: 0.8 - index * 0.02,
    kind: "guide" as const,
  })),
];

export type BlogPostMeta = {
  slug: string;
  title: string;
  description: string;
  date: string;
  lastModified: Date;
  kind: "blog" | "guide";
};

export type BlogPost = BlogPostMeta & {
  body: string;
};

export function blogBySlug(slug: string): BlogPostDef | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}

export function blogPathname(slug: string): string {
  return `/blog/${slug}`;
}
