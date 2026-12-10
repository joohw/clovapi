<script lang="ts">
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { isDefaultOllamaProfile, providerSlug } from "../lib/helpers";
  import { i18n, t } from "../lib/i18n";
  import {
    applyPresetToForm,
    closeProfileDialog,
    saveProfileFromDialog,
    store,
  } from "../lib/store.svelte";
  import Select from "./Select.svelte";

  const isOllamaEdit = $derived(
    store.profileDialogMode === "edit" && isDefaultOllamaProfile(store.editingProfileName),
  );
  const isCreate = $derived(store.profileDialogMode === "create");

  const apiStyleOptions = [
    { value: "chat", label: "chat" },
    { value: "responses", label: "responses" },
    { value: "message", label: "message (Anthropic)" },
    { value: "gemini", label: "gemini" },
  ];

  const presetOptions = $derived(
    store.presets.map((preset) => ({
      value: preset.id,
      label: preset.id === "custom" ? preset.apiName : `${preset.apiName} (${preset.id})`,
    })),
  );

  const adapterOptions = $derived.by(() => {
    void i18n.locale;
    return [
      { value: "openai-compatible", label: t("adapter.openaiCompatible.label") },
      { value: "manual", label: t("adapter.manual.label") },
    ];
  });

  const slugPreview = $derived(providerSlug(store.formName) || "provider");

  const copy = $derived.by(() => {
    void i18n.locale;
    return {
      ollamaTitle: t("profileDialog.title"),
      ollamaDescription: t("profileDialog.description"),
      createTitle: t("profileDialog.createTitle"),
      createDescription: t("profileDialog.createDescription", { slug: slugPreview }),
      editApiTitle: t("profileDialog.editApiTitle"),
      editApiDescription: t("profileDialog.editApiDescription"),
      preset: t("profileDialog.preset"),
      providerName: t("profileDialog.providerName"),
      providerNamePlaceholder: t("profileDialog.providerNamePlaceholder"),
      providerSlugPreview: t("profileDialog.providerSlugPreview"),
      modelAdapter: t("profileDialog.modelAdapter"),
      defaultModel: t("profileDialog.defaultModel"),
      defaultModelPlaceholder: t("profileDialog.defaultModelPlaceholder"),
      apiStyle: t("modelDialog.apiStyle"),
      apiUrl: t("profileDialog.apiUrl"),
      apiKeyPlaceholder: t("profileDialog.apiKeyPlaceholder"),
      cancel: t("common.cancel"),
      save: t("common.save"),
    };
  });

  const dialogTitle = $derived(
    isOllamaEdit ? copy.ollamaTitle : isCreate ? copy.createTitle : copy.editApiTitle,
  );
  const dialogDescription = $derived(
    isOllamaEdit
      ? copy.ollamaDescription
      : isCreate
        ? copy.createDescription
        : copy.editApiDescription,
  );

  function onPresetChange(nextId: string) {
    applyPresetToForm(nextId);
  }

  function onOpenChange(open: boolean) {
    if (!open) closeProfileDialog();
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    void saveProfileFromDialog();
  }
</script>

<Dialog.Root bind:open={store.profileDialogOpen} onOpenChange={onOpenChange}>
  <Dialog.Content showCloseButton={false} class="sm:max-w-lg">
    <form class="flex flex-col gap-4" onsubmit={onSubmit}>
      <Dialog.Header>
        <Dialog.Title>{dialogTitle}</Dialog.Title>
        <Dialog.Description>{dialogDescription}</Dialog.Description>
      </Dialog.Header>

      <div class="grid gap-4">
        {#if !isOllamaEdit}
          {#if isCreate && presetOptions.length > 0}
            <div class="grid gap-2">
              <Label for="profile-preset">{copy.preset}</Label>
              <Select
                block
                value={store.presetId}
                options={presetOptions}
                onchange={onPresetChange}
              />
            </div>
          {/if}

          <div class="grid gap-2">
            <div class="flex items-center justify-between gap-2">
              <Label for="profile-name">{copy.providerName}</Label>
              {#if store.formName.trim()}
                <span class="font-mono text-xs text-muted-foreground">
                  {copy.providerSlugPreview}: {slugPreview}
                </span>
              {/if}
            </div>
            <Input
              id="profile-name"
              bind:value={store.formName}
              disabled={store.formNameDisabled}
              required
              placeholder={copy.providerNamePlaceholder}
            />
          </div>
        {/if}

        <div class="grid gap-2">
          <Label for="profile-base-url">{copy.apiUrl}</Label>
          <Input
            id="profile-base-url"
            bind:value={store.formBaseUrl}
            required
            placeholder={isOllamaEdit ? "http://127.0.0.1:11434/v1" : "https://api.deepseek.com/v1"}
          />
        </div>

        <div class="grid gap-2">
          <Label for="profile-api-key">API Key</Label>
          <Input
            id="profile-api-key"
            bind:value={store.formApiKey}
            placeholder={isOllamaEdit ? copy.apiKeyPlaceholder : "sk-..."}
          />
        </div>

        {#if !isOllamaEdit}
          <div class="grid gap-2">
            <Label for="profile-model-adapter">{copy.modelAdapter}</Label>
            <Select block bind:value={store.formModelAdapter} options={adapterOptions} />
          </div>

          {#if isCreate}
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="grid gap-2">
                <Label for="profile-default-model">{copy.defaultModel}</Label>
                <Input
                  id="profile-default-model"
                  bind:value={store.formModelName}
                  placeholder={copy.defaultModelPlaceholder}
                />
              </div>
              <div class="grid gap-2">
                <Label for="profile-default-style">{copy.apiStyle}</Label>
                <Select block bind:value={store.formModelApiStyle} options={apiStyleOptions} />
              </div>
            </div>
          {/if}
        {/if}
      </div>

      <Dialog.Footer class="border-t border-border pt-4">
        <Button type="button" variant="outline" onclick={() => closeProfileDialog()}>
          {copy.cancel}
        </Button>
        <Button type="submit">{copy.save}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
