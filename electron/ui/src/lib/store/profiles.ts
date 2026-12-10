import {
  canManuallyManageVendorModels,
  isBuiltinCustomApiVendorName,
  isBuiltinSubscriptionVendorName,
  isBuiltinVendorName,
  isDefaultCustomApiProfile,
  isDefaultOllamaProfile,
  isOllamaVendor,
  normalizeModelAdapter,
  normalizeRouteBackend,
  normalizeSubscriptionAccount,
  normalizeVendor,
  normalizeVendorModel,
  providerIdForVendor,
  providerSlug,
  resolveVendorByName,
  userVisibleVendors,
} from "../helpers";
import { CUSTOM_PRESET_ID, OLLAMA_DEFAULTS, OLLAMA_PROFILE_NAME, isElectronRenderer } from "../constants";
import { t } from "../i18n";
import { toast } from "../toast";
import { loadPresets } from "./presets";
import { store } from "./state.svelte";
import { persistProfiles } from "./profile-persist";
import { applyVendorUsageCache, applyVendorUsageFromProfiles } from "./vendor-usage";

export { persistProfiles };

export async function loadProfilesFromDisk() {
  const bridge = window.clovapiCli;
  if (!bridge?.profilesLoad) {
    toast.error(isElectronRenderer() ? t("toast.profilesBridgeMissing") : t("toast.profilesBridgeBrowser"));
    return;
  }

  const result = await bridge.profilesLoad();
  if (!result?.ok) {
    toast.error(result?.error || t("toast.profilesLoadFailed"));
    return;
  }

  store.profiles = (result.profiles || []).map(normalizeVendor);
  store.subscriptionAccounts = (result.subscriptionAccounts || []).map(normalizeSubscriptionAccount);
  store.routeBackends = (result.routeBackends || []).map(normalizeRouteBackend);
  applyVendorUsageFromProfiles(store.profiles);
  applyVendorUsageCache(result.usageCache?.usages || []);
  if (result.proxy) {
    store.proxyHost = String(result.proxy.host || store.proxyHost || "127.0.0.1");
    store.proxyPort = Number(result.proxy.port) || 27483;
    const displayHost =
      store.proxyHost === "0.0.0.0" || store.proxyHost === "::" ? "127.0.0.1" : store.proxyHost;
    store.proxyBaseUrl = `http://${displayHost}:${store.proxyPort}`;
    store.proxyAddressDraft = store.proxyBaseUrl;
  }
  store.profilesPath = result.path || "";

  if (
    !store.profiles.some((p) => isDefaultOllamaProfile(p.name)) ||
    !store.profiles.some((p) => isDefaultCustomApiProfile(p.name))
  ) {
    const resaved = await persistProfiles();
    if (!resaved?.ok) return;
  }
}

function slugModelId(label: string, model: string): string {
  const base = String(label || model || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.+-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `model-${Date.now()}`;
}

export function openProfileDialog(mode: "create" | "edit", profileName = "") {
  if (!store.presets.length) {
    void loadPresets();
  }
  if (mode === "create") {
    store.profileDialogMode = "create";
    store.editingProfileName = "";
    store.formNameDisabled = false;
    store.presetId = CUSTOM_PRESET_ID;
    store.formName = "";
    store.formBaseUrl = "";
    store.formApiKey = "";
    store.formModelAdapter = "openai-compatible";
    store.formModelName = "";
    store.formModelLabel = "";
    store.formModelApiStyle = "responses";
    store.profileDialogOpen = true;
    return;
  }

  const profile = resolveVendorByName(store.profiles, profileName);
  if (!profile) return;
  if (profile.kind === "subscription" || isDefaultCustomApiProfile(profile.name)) return;
  store.editingProfileName = profile.name;
  store.profileDialogMode = "edit";
  store.formName = profile.name;
  store.formNameDisabled = isDefaultOllamaProfile(profile.name);
  store.formBaseUrl = profile.baseUrl;
  store.formApiKey = profile.apiKey;
  store.formModelAdapter = profile.modelAdapter;
  store.profileDialogOpen = true;
}

export function closeProfileDialog() {
  store.profileDialogOpen = false;
  store.formNameDisabled = false;
  store.editingProfileName = "";
}

export function openModelDialog(mode: "create" | "edit", vendorName: string, modelId = "") {
  const vendor = resolveVendorByName(store.profiles, vendorName);
  if (vendor && !canManuallyManageVendorModels(vendor)) {
    toast.warning(
      isOllamaVendor(vendor)
        ? t("toast.ollamaManualOnly")
        : t("toast.subscriptionManualOnly"),
    );
    return;
  }
  store.modelDialogVendorName = vendorName;
  store.modelDialogMode = mode;
  store.editingModelId = mode === "edit" ? modelId : "";
  const stored = resolveVendorByName(store.profiles, vendorName);
  const model = stored?.models.find((item) => item.id === modelId);
  const vendorSlug = stored ? providerIdForVendor(stored) : "";
  const matchingPreset = store.presets.find((item) => item.id === vendorSlug);
  const defaultApiStyle = stored?.models?.[0]?.apiStyle || matchingPreset?.apiStyle || "responses";
  store.formModelLabel = model?.label || "";
  store.formModelName = model?.model || "";
  store.formModelBaseUrl = model?.baseUrl || "";
  store.formModelApiKey = model?.apiKey || "";
  store.formModelApiStyle = model?.apiStyle || defaultApiStyle;
  store.modelDialogOpen = true;
}

export function closeModelDialog() {
  store.modelDialogOpen = false;
  store.editingModelId = "";
}

export async function saveProfileFromDialog() {
  const editName = store.editingProfileName;
  if (store.profileDialogMode === "edit" && isDefaultOllamaProfile(editName)) {
    const baseUrl = store.formBaseUrl.trim() || OLLAMA_DEFAULTS.baseUrl;
    const apiKey = store.formApiKey.trim() || OLLAMA_DEFAULTS.apiKey;
    if (!baseUrl) {
      toast.warning(t("toast.addressRequired"));
      return;
    }

    const existing = resolveVendorByName(store.profiles, editName);
    const payload = normalizeVendor({
      name: OLLAMA_PROFILE_NAME,
      kind: "local",
      localProvider: "ollama",
      modelAdapter: "ollama",
      baseUrl,
      apiKey,
      models: existing?.models || [],
    });

    const existingIdx = store.profiles.findIndex(
      (item) => item.name.toLowerCase() === payload.name.toLowerCase(),
    );
    if (existingIdx >= 0) store.profiles[existingIdx] = payload;
    else store.profiles.push(payload);

    const saved = await persistProfiles();
    if (!saved?.ok) {
      toast.error(saved?.error || t("toast.profilesSaveFailed"));
      return;
    }

    closeProfileDialog();
    return;
  }

  const name = store.formName.trim();
  const baseUrl = store.formBaseUrl.trim();
  const apiKey = store.formApiKey.trim();
  if (!name) {
    toast.warning(t("toast.providerNameRequired"));
    return;
  }
  if (isBuiltinVendorName(name)) {
    toast.warning(t("toast.providerNameReserved"));
    return;
  }
  const slug = providerSlug(name);
  if (!slug) {
    toast.warning(t("toast.providerNameInvalid"));
    return;
  }
  if (!baseUrl) {
    toast.warning(t("toast.addressRequired"));
    return;
  }

  const editKey = editName.trim().toLowerCase();
  const conflict = userVisibleVendors(store.profiles).find((item) => {
    if (store.profileDialogMode === "edit" && item.name.toLowerCase() === editKey) {
      return false;
    }
    return item.name.toLowerCase() === name.toLowerCase() || providerIdForVendor(item) === slug;
  });
  if (conflict) {
    toast.error(t("toast.providerExists", { name }));
    return;
  }

  const existing =
    store.profileDialogMode === "edit" ? resolveVendorByName(store.profiles, editName) : undefined;
  const initialModel = store.formModelName.trim();
  const initialModels =
    store.profileDialogMode === "create" && initialModel
      ? [
          normalizeVendorModel({
            id: slugModelId(store.formModelLabel.trim() || initialModel, initialModel),
            label: store.formModelLabel.trim() || initialModel,
            model: initialModel,
            apiStyle: store.formModelApiStyle || "responses",
          }),
        ]
      : existing?.models || [];

  const payload = normalizeVendor({
    name,
    kind: "api",
    modelAdapter: normalizeModelAdapter(store.formModelAdapter, "api"),
    baseUrl,
    apiKey,
    usageQuery: existing?.usageQuery,
    usage: existing?.usage,
    models: initialModels,
  });

  const existingIdx =
    store.profileDialogMode === "edit"
      ? store.profiles.findIndex((item) => item.name.toLowerCase() === editKey)
      : -1;
  if (existingIdx >= 0) store.profiles[existingIdx] = payload;
  else store.profiles.push(payload);

  const saved = await persistProfiles();
  if (!saved?.ok) {
    toast.error(saved?.error || t("toast.profilesSaveFailed"));
    return;
  }

  closeProfileDialog();
}

export async function saveModelFromDialog() {
  const vendorName = String(store.modelDialogVendorName || "").trim();
  const label = store.formModelLabel.trim();
  const model = store.formModelName.trim();
  const baseUrl = store.formModelBaseUrl.trim();
  const apiKey = store.formModelApiKey.trim();
  if (!vendorName || !label || !model) {
    toast.warning(t("toast.modelFieldsRequired"));
    return;
  }

  const vendor = resolveVendorByName(store.profiles, vendorName);
  if (!vendor) {
    toast.error(t("toast.vendorNotFound"));
    return;
  }

  const isCustomApi = isDefaultCustomApiProfile(vendor.name);
  if (isCustomApi && (!baseUrl || !apiKey)) {
    toast.warning(t("toast.customApiModelFields"));
    return;
  }

  const vendorIdx = store.profiles.findIndex(
    (item) => item.name.toLowerCase() === vendor.name.toLowerCase() && item.kind === vendor.kind,
  );
  if (vendorIdx < 0) {
    toast.error(t("toast.vendorNotFound"));
    return;
  }
  if (!canManuallyManageVendorModels(vendor)) {
    toast.warning(
      isOllamaVendor(vendor)
        ? t("toast.ollamaManualOnly")
        : t("toast.subscriptionManualOnly"),
    );
    return;
  }
  const models = [...(vendor.models || [])];
  const modelId =
    store.modelDialogMode === "edit" && store.editingModelId
      ? store.editingModelId
      : slugModelId(label, model);

  if (
    store.modelDialogMode === "create" &&
    models.some((item) => item.id.toLowerCase() === modelId.toLowerCase())
  ) {
    toast.error(t("toast.modelIdExists", { id: modelId }));
    return;
  }

  const entry = normalizeVendorModel({
    id: modelId,
    label,
    model,
    apiStyle: store.formModelApiStyle,
    baseUrl: isCustomApi ? baseUrl : undefined,
    apiKey: isCustomApi ? apiKey : undefined,
  });

  const idx = models.findIndex((item) => item.id === store.editingModelId);
  if (idx >= 0) models[idx] = entry;
  else models.push(entry);

  store.profiles[vendorIdx] = { ...vendor, models };

  const saved = await persistProfiles();
  if (!saved?.ok) {
    toast.error(saved?.error || t("toast.modelSaveFailed"));
    return;
  }

  closeModelDialog();
}

export async function removeProfile(profileName: string) {
  const key = String(profileName || "").trim();
  if (isDefaultOllamaProfile(key)) {
    toast.warning(t("toast.ollamaBuiltin"));
    return;
  }
  if (isBuiltinSubscriptionVendorName(key)) {
    toast.warning(t("toast.subscriptionBuiltin"));
    return;
  }
  if (isBuiltinCustomApiVendorName(key)) {
    toast.warning(t("toast.customApiBuiltin"));
    return;
  }
  store.profiles = store.profiles.filter((item) => item.name.toLowerCase() !== key.toLowerCase());
  const saved = await persistProfiles();
  if (!saved?.ok) {
    toast.error(saved?.error || t("toast.profilesSaveFailed"));
  }
}

export async function removeVendorModel(vendorName: string, modelId: string) {
  const vendor = store.profiles.find((item) => item.name === vendorName);
  if (!vendor) return;
  if (isOllamaVendor(vendor)) {
    toast.warning(t("toast.ollamaNoManualDelete"));
    return;
  }
  if (vendor.kind === "subscription" && (vendor.models || []).length <= 1) {
    toast.warning(t("toast.subscriptionKeepOne"));
    return;
  }
  vendor.models = (vendor.models || []).filter((item) => item.id !== modelId);
  const saved = await persistProfiles();
  if (!saved?.ok) {
    toast.error(saved?.error || t("toast.modelDeleteFailed"));
  }
}
