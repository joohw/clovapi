<script lang="ts">
  import { Button } from "$lib/components/ui/button/index.js";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import { copyTextWithToast } from "../lib/clipboard";
  import {
    buildUnifiedGatewayBaseURL,
    buildUnifiedModelId,
    modelBindingValue,
    modelTestStatusKey,
  } from "../lib/helpers";
  import { displayVendorName, i18n, t } from "../lib/i18n";
  import {
    getModelTest,
    isModelTesting,
    isSubscriptionLogging,
    runModelTest,
    setActiveTab,
    store,
  } from "../lib/store.svelte";
  import { formatModelTestSummary } from "../lib/store/model-tests";
  import type { ModelListItem, ModelTestStatus } from "../global";
  import ListRow from "./ListRow.svelte";
  import SectionCard from "./SectionCard.svelte";
  import VendorIcon from "./VendorIcon.svelte";

  type ModelGroup = {
    key: string;
    proxyBaseUrl: string;
    providerId: string;
    vendorName: string;
    source: string;
    models: ModelListItem[];
  };

  const rows = $derived(store.modelList || []);
  const unifiedOpenAIUrl = $derived(
    store.modelListGatewayUrl.trim() || buildUnifiedGatewayBaseURL(store.proxyPort, store.proxyHost),
  );
  const unifiedRootUrl = $derived(
    buildUnifiedGatewayBaseURL(store.proxyPort, store.proxyHost, "message"),
  );

  const copy = $derived.by(() => {
    void i18n.locale;
    return {
      title: t("modelList.title"),
      description: t("modelList.description", { count: rows.length }),
      empty: t("modelList.empty"),
      provider: t("modelList.provider"),
      modelId: t("modelList.modelId"),
      unifiedModelId: t("modelList.unifiedModelId"),
      gatewayBaseUrl: t("modelList.gatewayBaseUrl"),
      gatewayOpenAI: t("modelList.gatewayOpenAI"),
      gatewayAnthropicGemini: t("modelList.gatewayAnthropicGemini"),
      apiStyle: t("modelList.apiStyle"),
      proxyBaseUrl: t("vendorDetail.proxyBaseUrl"),
      copyModel: t("modelList.copyModel"),
      copyProxy: t("modelList.copyProxy"),
      copyGateway: t("modelList.copyGateway"),
      openProfiles: t("tabs.profiles"),
      modelRowHint: t("vendorDetail.modelRowHint"),
      modelCopied: t("toast.modelNameCopied"),
      proxyCopied: t("toast.proxyBaseUrlCopied"),
      gatewayCopied: t("toast.gatewayBaseUrlCopied"),
    };
  });

  function vendorKindLine(row: ModelListItem): string {
    if (row.vendorKind === "subscription") return t("vendorKind.subscription");
    if (row.vendorKind === "local") return t("vendorKind.local", { provider: row.providerId });
    return t("vendorKind.api");
  }

  function rowUnifiedModelId(row: ModelListItem): string {
    return String(row.unifiedModelId || buildUnifiedModelId(row.providerId, row.modelId)).trim();
  }

  function rowGatewayBaseUrl(row: ModelListItem): string {
    return String(row.gatewayUrl || row.proxyBaseUrl || "").trim() || unifiedOpenAIUrl;
  }

  function providerBadgeText(row: ModelListItem): string {
    const name = String(row.vendorName || "").trim();
    return name ? displayVendorName(name) : row.providerId;
  }

  const groups = $derived.by(() => {
    const grouped = new Map<string, ModelGroup>();
    for (const row of rows) {
      const proxyBaseUrl = rowGatewayBaseUrl(row);
      const key = `${row.providerId || ""}/${row.vendorName || ""}`;
      const badge = providerBadgeText(row);
      const source = `${badge} / ${vendorKindLine(row)} / ${copy.provider}: ${row.providerId}`;
      const existing = grouped.get(key);
      if (existing) {
        if (!existing.source.includes(source)) existing.source = `${existing.source}, ${source}`;
        existing.models.push(row);
        continue;
      }
      grouped.set(key, {
        key,
        proxyBaseUrl,
        providerId: row.providerId,
        vendorName: badge,
        source,
        models: [row],
      });
    }
    return Array.from(grouped.values());
  });

  async function copyModel(row: ModelListItem) {
    const value = rowUnifiedModelId(row) || String(row.modelId || row.label || "").trim();
    if (!value) return;
    await copyTextWithToast(value, { success: copy.modelCopied });
  }

  async function copyProxyUrl(proxyBaseUrl: string, successMessage = copy.proxyCopied) {
    const value = String(proxyBaseUrl || "").trim();
    if (!value) return;
    await copyTextWithToast(value, { success: successMessage });
  }

  function modelTestStatus(value: string | undefined): "" | ModelTestStatus {
    if (value === "testing" || value === "pass" || value === "fail") return value;
    return "";
  }

  function modelTestUi(binding: string) {
    const entry = getModelTest(modelTestStatusKey(binding));
    if (!entry) {
      return { status: "" as const, summary: "" };
    }
    return {
      status: modelTestStatus(entry.status),
      summary: formatModelTestSummary(entry),
    };
  }

  function canRunModelTest(row: ModelListItem, testing: boolean) {
    return !store.running && !testing && !(row.vendorKind === "subscription" && isSubscriptionLogging(row.providerId));
  }

  function runModelTestFromRow(row: ModelListItem, binding: string, testing: boolean) {
    if (!canRunModelTest(row, testing)) return;
    void runModelTest(binding);
  }

  function onModelRowDoubleClick(row: ModelListItem, binding: string, testing: boolean) {
    runModelTestFromRow(row, binding, testing);
  }
</script>

<SectionCard title={copy.title} description={copy.description} fill>
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 px-4 py-2.5 text-xs">
    <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span class="font-medium text-foreground">{copy.gatewayBaseUrl}:</span>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground ring-1 ring-border/70 transition-colors hover:bg-muted"
        title={copy.copyGateway}
        onclick={() => void copyProxyUrl(unifiedOpenAIUrl, copy.gatewayCopied)}
      >
        <span class="text-muted-foreground">{copy.gatewayOpenAI}:</span>
        <span>{unifiedOpenAIUrl}</span>
        <CopyIcon class="size-2.5 text-muted-foreground" />
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground ring-1 ring-border/70 transition-colors hover:bg-muted"
        title={copy.copyGateway}
        onclick={() => void copyProxyUrl(unifiedRootUrl, copy.gatewayCopied)}
      >
        <span class="text-muted-foreground">{copy.gatewayAnthropicGemini}:</span>
        <span>{unifiedRootUrl}</span>
        <CopyIcon class="size-2.5 text-muted-foreground" />
      </button>
    </div>
  </div>

  {#if !rows.length}
    <button
      type="button"
      class="flex w-full flex-col items-center gap-2 px-4 py-6 text-center text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      onclick={() => setActiveTab("profiles")}
    >
      <span class="text-muted-foreground">{copy.empty}</span>
      <span class="font-medium text-foreground">{copy.openProfiles}</span>
    </button>
  {:else}
    {#each groups as group (group.key)}
      <div class="border-b border-border last:border-b-0">
        <div class="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3">
          <div class="self-center">
            <VendorIcon providerId={group.providerId} />
          </div>
          <div class="min-w-0 space-y-1">
            {#if group.proxyBaseUrl}
              <div class="flex min-w-0 items-baseline gap-1 text-sm font-medium leading-relaxed">
                <span class="shrink-0 text-muted-foreground">{copy.proxyBaseUrl}:</span>
                <span class="min-w-0 break-all font-mono text-xs">{group.proxyBaseUrl}</span>
              </div>
            {/if}
            <p class="break-all text-xs leading-relaxed text-muted-foreground">{group.source}</p>
          </div>
          {#if group.proxyBaseUrl}
            <Button
              size="icon-xs"
              variant="outline"
              type="button"
              class="shrink-0"
              aria-label={copy.copyProxy}
              title={copy.copyProxy}
              onclick={() => void copyProxyUrl(group.proxyBaseUrl)}
            >
              <CopyIcon class="size-3" />
            </Button>
          {:else}
            <div class="size-6" aria-hidden="true"></div>
          {/if}
        </div>

        <div class="border-t border-border" aria-hidden="true"></div>

        <div>
          {#each group.models as row, index (`${group.key}/${row.modelId}`)}
            {@const binding = modelBindingValue(row.providerId, row.modelId)}
            {@const unifiedId = rowUnifiedModelId(row)}
            {@const badge = providerBadgeText(row)}
            {@const testKey = modelTestStatusKey(binding)}
            {@const test = modelTestUi(binding)}
            {@const testing = isModelTesting(testKey)}
            <ListRow
              title={row.label || row.modelId}
              lines={[`${copy.unifiedModelId}: ${unifiedId}`, `${copy.apiStyle}: ${row.apiStyle}`]}
              showStatusDot={Boolean(test.status || test.summary)}
              testStatus={test.status}
              testSummary={test.summary}
              rowTitle={copy.modelRowHint}
              class={index === 0 ? "border-t-0 py-2.5" : "py-2.5"}
              onDoubleClick={() => onModelRowDoubleClick(row, binding, testing)}
            >
              {#snippet leading()}
                <div class="size-10" aria-hidden="true"></div>
              {/snippet}
              {#snippet actions()}
                <span class="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {badge}
                </span>
                <Button
                  size="icon-xs"
                  variant="outline"
                  type="button"
                  class="shrink-0"
                  aria-label={copy.copyModel}
                  title={copy.copyModel}
                  disabled={testing}
                  onclick={() => void copyModel(row)}
                >
                  <CopyIcon class="size-3" />
                </Button>
              {/snippet}
            </ListRow>
          {/each}
        </div>
      </div>
    {/each}
  {/if}
</SectionCard>
