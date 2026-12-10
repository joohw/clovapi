<script lang="ts">
  import { Button } from "$lib/components/ui/button/index.js";
  import {
    canManuallyManageVendorModels,
    isDefaultCustomApiProfile,
    isNamedApiVendor,
    isOllamaVendor,
    managedVendorList,
    providerIdForVendor,
    subscriptionStatusForVendor,
    vendorSummaryLine,
  } from "../lib/helpers";
  import { displayVendorName, i18n, t } from "../lib/i18n";
  import {
    addSubscriptionAccount,
    cancelSubscriptionLogin,
    canFetchVendorModels,
    fetchVendorModels,
    isSubscriptionLogging,
    isVendorFetching,
    openModelDialog,
    openProfileDialog,
    removeProfile,
    store,
    vendorUsageSummaryForVendor,
  } from "../lib/store.svelte";
  import { OLLAMA_PROFILE_NAME } from "../lib/constants";
  import ListRow from "./ListRow.svelte";
  import SectionCard from "./SectionCard.svelte";
  import VendorDetailPanel from "./VendorDetailPanel.svelte";
  import VendorIcon from "./VendorIcon.svelte";

  const vendorList = $derived(managedVendorList(store.profiles));
  const copy = $derived.by(() => {
    void i18n.locale;
    return {
      title: t("profiles.title"),
      description: t("profiles.description"),
      addProvider: t("profiles.addProvider"),
      addSubscription: t("vendorDetail.addSubscription"),
      editConnection: t("vendorDetail.editConnection"),
      addModel: t("common.addModel"),
      fetchModels: t("common.fetchModels"),
      fetching: t("common.fetching"),
      edit: t("common.edit"),
      delete: t("common.delete"),
      cancel: t("common.cancel"),
    };
  });

  function summaryLine(vendor: (typeof vendorList)[number]) {
    const providerId = providerIdForVendor(vendor);
    const sub = subscriptionStatusForVendor(vendor, store.subscriptions);
    const base = vendorSummaryLine(vendor, sub, store.ollamaInstalled);
    const usage = vendorUsageSummaryForVendor(vendor, store.subscriptions);
    const details = usage ? `${base} · ${usage}` : base;
    return providerId ? `${providerId} · ${details}` : details;
  }
</script>

<SectionCard title={copy.title} description={copy.description} fill>
  {#snippet actions()}
    <Button
      size="sm"
      disabled={store.running}
      onclick={() => openProfileDialog("create")}
    >
      {copy.addProvider}
    </Button>
  {/snippet}

  {#each vendorList as vendor (vendor.name)}
    <div class="border-b border-border last:border-b-0">
      <ListRow
        title={displayVendorName(vendor.name)}
        lines={[summaryLine(vendor)]}
        centerContent
      >
        {#snippet leading()}
          <VendorIcon providerId={providerIdForVendor(vendor)} />
        {/snippet}
        {#snippet actions()}
          {#if vendor.kind === "subscription"}
            {#if isSubscriptionLogging(vendor.subscriptionProviderId)}
              <Button size="sm" variant="outline" onclick={() => void cancelSubscriptionLogin(vendor.subscriptionProviderId)}>
                {copy.cancel}
              </Button>
            {:else}
              <Button size="sm" onclick={() => void addSubscriptionAccount(vendor.subscriptionProviderId)}>
                {copy.addSubscription}
              </Button>
            {/if}
          {:else if isOllamaVendor(vendor)}
            <Button
              size="sm"
              variant="outline"
              disabled={store.running}
              onclick={() => openProfileDialog("edit", OLLAMA_PROFILE_NAME)}
            >
              {copy.editConnection}
            </Button>
          {:else if isDefaultCustomApiProfile(vendor.name)}
            <Button
              size="sm"
              variant="outline"
              disabled={store.running}
              onclick={() => openModelDialog("create", vendor.name)}
            >
              {copy.addModel}
            </Button>
          {:else if isNamedApiVendor(vendor)}
            {#if canFetchVendorModels(vendor)}
              <Button
                size="sm"
                variant="outline"
                disabled={store.running || isVendorFetching(vendor.name)}
                onclick={() => void fetchVendorModels(vendor.name)}
              >
                {isVendorFetching(vendor.name) ? copy.fetching : copy.fetchModels}
              </Button>
            {/if}
            {#if canManuallyManageVendorModels(vendor)}
              <Button
                size="sm"
                variant="outline"
                disabled={store.running}
                onclick={() => openModelDialog("create", vendor.name)}
              >
                {copy.addModel}
              </Button>
            {/if}
            <Button
              size="sm"
              variant="outline"
              disabled={store.running}
              onclick={() => openProfileDialog("edit", vendor.name)}
            >
              {copy.edit}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={store.running}
              onclick={() => void removeProfile(vendor.name)}
            >
              {copy.delete}
            </Button>
          {/if}
        {/snippet}
      </ListRow>
      <VendorDetailPanel vendor={vendor} />
    </div>
  {/each}
</SectionCard>
