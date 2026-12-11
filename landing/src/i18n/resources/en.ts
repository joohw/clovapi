const en = {
  header: {
    home: "Home",
    skill: "Skill",
    blog: "Blog",
    backHome: "Back to home",
    github: "GitHub",
    switchToLight: "Switch to light mode",
    switchToDark: "Switch to dark mode",
    language: "Language",
    switchToZh: "Switch to Chinese",
    switchToEn: "Switch to English",
  },
  home: {
    title: "Local unified AI API gateway",
    subtitle:
      "Aggregate 12+ cloud presets, Claude & Codex OAuth subscriptions, and local Ollama behind one unified entry point.",
    quickStart: "Quick start",
    quickStartHint: "Start the local gateway and point your tools at http://127.0.0.1:27483/v1.",
    useCaseAlt: "clovapi desktop showing provider profiles, local unified gateway, and SQLite request logs",
    copy: "Copy",
    copySuccess: "Copied to clipboard",
    copyFailed: "Copy failed",
    featuresTitle: "Minimalist, fast, strictly local",
    featuresSubtitle:
      "No cloud relay or sign-in. One local gateway for aggregation, routing, and logs.",
    features: {
      gateway: {
        title: "Unified /v1 endpoint",
        description:
          "Serve OpenAI, Anthropic, and Gemini clients from one 127.0.0.1:27483 address.",
      },
      presets: {
        title: "Presets, OAuth & Ollama",
        description:
          "12+ built-in presets plus Claude / Codex OAuth subscriptions and local Ollama.",
      },
      failover: {
        title: "Exact routing & failover",
        description:
          "Pass provider/model to pin a backend, or a bare model for priority failover.",
      },
      localControl: {
        title: "Local privacy & Web UI",
        description:
          "Keys stay in profiles.json, with SQLite logs and the clovapi serve four-tab UI.",
      },
    },
    devFirstTitle: "Developer-first",
    devFirstSubtitle:
      "Install via npm, embed inside agent apps, and inspect plain local state.",
    devFirstItems: {
      npmPackage: {
        title: "One npm command",
        description:
          "@clovapi/cli ships the native Go core across macOS, Windows, and Linux.",
      },
      embeddable: {
        title: "Embed in agent apps",
        description:
          "Spawn the headless daemon inside desktop or CLI agents for instant multi-model /v1.",
      },
      plainConfig: {
        title: "Plain profiles.json",
        description:
          "Providers and priorities stay in readable local JSON with locked atomic writes.",
      },
      scriptableCli: {
        title: "Scriptable --json CLI",
        description:
          "Probes before saving; health, test, and logs emit structured JSON for scripts.",
      },
    },
    downloadMac: "Download for macOS",
    downloadWindows: "Download for Windows",
    ctaTitle: "One local gateway for every model API",
    ctaSubtitle:
      "Download Clov API Proxy for desktop, or run @clovapi/cli and clovapi serve.",
    ctaGithub: "View on GitHub",
    footerTagline: "Local unified AI API gateway",
    footerCopyright: "(c) 2026 clovapi",
  },
  skill: {
    title: "clovapi Skill",
    subtitle: "A compact guide for AI assistants to configure providers and call the local unified gateway.",
    promptLabel: "Prompt",
    prompt: "Read and use this clovapi skill: {{url}}",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Copy failed",
  },
  blog: {
    indexTitle: "Articles",
    indexSubtitle: "Local unified gateway, OAuth subscriptions, and SQLite call debugging.",
    guideLabel: "Tutorial",
    blogLabel: "Blog",
    backToBlog: "Back to articles",
    viewSkill: "View Skill",
  },
} as const;

export default en;
