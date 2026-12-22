package profile

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/provider"
)

const (
	ModelBindingPrefix   = "@model:"
	OllamaProfileName    = "Ollama"
	CustomAPIProfileName = "Custom API"
)

var subscriptionVendorDefs = []struct {
	SubscriptionProviderID string
	Name                   string
}{
	{SubscriptionProviderID: provider.ClaudeCodeProviderID, Name: provider.ClaudeCodeVendorName},
	{SubscriptionProviderID: provider.CodexProviderID, Name: provider.CodexVendorName},
	{SubscriptionProviderID: provider.CopilotProviderID, Name: provider.CopilotVendorName},
}

// NormalizeAPIStyle maps legacy/desktop style strings to canonical apistyle values.
func NormalizeAPIStyle(raw string) apistyle.Style {
	if st, err := apistyle.Parse(raw); err == nil {
		return st
	}
	return apistyle.OpenAIResponses
}

func normalizeProfileKind(kind string) string {
	k := strings.ToLower(strings.TrimSpace(kind))
	if k == "subscription" || k == "local" {
		return k
	}
	return "api"
}

func normalizeModelAdapter(raw, vendorKind, localProvider string) string {
	kind := strings.ToLower(strings.TrimSpace(vendorKind))
	if kind == "subscription" {
		return "subscription"
	}
	id := strings.TrimSpace(raw)
	switch id {
	case "manual", "openai-compatible", "ollama", "subscription":
		return id
	}
	if kind == "local" && strings.EqualFold(strings.TrimSpace(localProvider), provider.OllamaProviderID) {
		return "ollama"
	}
	return "openai-compatible"
}

// NormalizeModelEntry returns a desktop model row with defaults filled in.
func NormalizeModelEntry(raw Model, index int) Model {
	model := strings.TrimSpace(raw.Model)
	id := strings.TrimSpace(raw.ID)
	if id == "" {
		if index == 0 {
			id = "default"
		} else {
			id = fmt.Sprintf("model-%d", index+1)
		}
	}
	label := strings.TrimSpace(raw.Label)
	if label == "" {
		label = firstNonEmpty(model, id)
	}
	if model == "" {
		model = id
	}
	return Model{
		ID:            id,
		Label:         label,
		Model:         model,
		APIStyle:      NormalizeAPIStyle(string(raw.APIStyle)),
		BaseURL:       strings.TrimSpace(raw.BaseURL),
		APIKey:        strings.TrimSpace(raw.APIKey),
		OutboundProxy: strings.TrimSpace(raw.OutboundProxy),
	}
}

func normalizeVendorModels(models []Model) []Model {
	if len(models) == 0 {
		return nil
	}
	out := make([]Model, len(models))
	for i, m := range models {
		out[i] = NormalizeModelEntry(m, i)
	}
	return out
}

func normalizeAPIAccounts(accounts []APIAccount, kind, fallbackBaseURL string) []APIAccount {
	if strings.ToLower(strings.TrimSpace(kind)) != "api" || len(accounts) == 0 {
		return nil
	}
	out := make([]APIAccount, 0, len(accounts))
	seen := map[string]struct{}{}
	for i, raw := range accounts {
		apiKey := strings.TrimSpace(raw.APIKey)
		baseURL := strings.TrimSpace(raw.BaseURL)
		if baseURL == "" {
			baseURL = strings.TrimSpace(fallbackBaseURL)
		}
		if apiKey == "" && baseURL == "" {
			continue
		}
		id := strings.TrimSpace(raw.ID)
		if id == "" {
			id = fmt.Sprintf("acc-%d", i+1)
		}
		key := strings.ToLower(id)
		if _, ok := seen[key]; ok {
			id = fmt.Sprintf("%s-%d", id, i+1)
			key = strings.ToLower(id)
		}
		seen[key] = struct{}{}
		label := strings.TrimSpace(raw.Label)
		if label == "" {
			label = fmt.Sprintf("Account %d", len(out)+1)
		}
		out = append(out, APIAccount{
			ID:            id,
			Label:         label,
			BaseURL:       baseURL,
			APIKey:        apiKey,
			OutboundProxy: strings.TrimSpace(raw.OutboundProxy),
		})
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// NormalizeVendorProfile normalizes one vendor profile from disk or UI input.
func NormalizeVendorProfile(p Profile, index int) Profile {
	name := strings.TrimSpace(p.Name)
	if name == "" {
		name = fmt.Sprintf("vendor-%d", index+1)
	}
	kind := normalizeProfileKind(p.Kind)
	localProvider := strings.TrimSpace(p.LocalProvider)
	models := normalizeVendorModels(p.Models)
	baseURL := strings.TrimSpace(p.BaseURL)
	apiKey := p.APIKey
	outboundProxy := strings.TrimSpace(p.OutboundProxy)
	accounts := normalizeAPIAccounts(p.Accounts, kind, baseURL)
	if len(accounts) > 0 {
		baseURL = firstNonEmpty(accounts[0].BaseURL, baseURL)
		apiKey = firstNonEmpty(accounts[0].APIKey, apiKey)
	}
	apiStyle := NormalizeAPIStyle(string(firstStyle(
		p.APIStyle,
		func() apistyle.Style {
			if len(models) > 0 {
				return models[0].APIStyle
			}
			return ""
		}(),
	)))
	aggregateModel := strings.TrimSpace(p.Model)
	if aggregateModel == "" && len(models) > 0 {
		aggregateModel = models[0].Model
	}
	if (kind == "subscription" || kind == "local") && len(models) == 0 {
		aggregateModel = ""
	}
	return Profile{
		Name:                   name,
		Kind:                   kind,
		LocalProvider:          localProvider,
		SubscriptionProviderID: strings.TrimSpace(p.SubscriptionProviderID),
		ModelAdapter:           normalizeModelAdapter(p.ModelAdapter, kind, localProvider),
		APIStyle:               apiStyle,
		BaseURL:                baseURL,
		APIKey:                 apiKey,
		Model:                  aggregateModel,
		Models:                 models,
		DisabledModels:         p.DisabledModels,
		Accounts:               accounts,
		OutboundProxy:          outboundProxy,
		UsageQuery:             normalizeUsageQuery(p.UsageQuery, kind),
	}
}

func normalizeUsageQuery(q *UsageQuery, kind string) *UsageQuery {
	if strings.ToLower(strings.TrimSpace(kind)) != "api" {
		return nil
	}
	if q == nil {
		return &UsageQuery{Enabled: true, TemplateType: "auto"}
	}
	out := &UsageQuery{
		Enabled:          q.Enabled,
		TemplateType:     strings.ToLower(strings.TrimSpace(q.TemplateType)),
		AutoIntervalMins: q.AutoIntervalMins,
	}
	if out.TemplateType == "" {
		out.TemplateType = "auto"
	}
	return out
}

func isLocalProxyStubProfileName(name string) bool {
	return strings.HasPrefix(strings.TrimSpace(name), "__local_proxy_")
}

func isInternalStoreProfileName(name string) bool {
	key := strings.TrimSpace(name)
	if !strings.HasPrefix(key, "__") {
		return false
	}
	return isLocalProxyStubProfileName(key) || key == "__claude_subscription__" || key == "__codex_subscription__"
}

// ProviderIDFromStoreProfile maps a persisted vendor profile to a provider id.
func ProviderIDFromStoreProfile(p Profile) string {
	kind := strings.ToLower(strings.TrimSpace(p.Kind))
	switch kind {
	case "subscription":
		subID := strings.TrimSpace(p.SubscriptionProviderID)
		if isKnownSubscriptionProviderID(subID) {
			return subID
		}
		if id := provider.ProviderIDFromVendorName(p.Name); isKnownSubscriptionProviderID(id) {
			return id
		}
		return ""
	case "local":
		if strings.EqualFold(strings.TrimSpace(p.Name), OllamaProfileName) {
			return provider.OllamaProviderID
		}
		return provider.Slug(p.Name)
	case "api":
		if strings.EqualFold(strings.TrimSpace(p.Name), CustomAPIProfileName) {
			return provider.CustomAPIProviderID
		}
		return provider.Slug(p.Name)
	default:
		return ""
	}
}

// IsAllowedUserVendorProfile reports whether a user-facing vendor may be persisted.
func IsAllowedUserVendorProfile(p Profile) bool {
	name := strings.TrimSpace(p.Name)
	if name == "" || isInternalStoreProfileName(name) {
		return false
	}
	return ProviderIDFromStoreProfile(p) != ""
}

// IsAllowedStoreProfile reports whether a profile row may remain in the store.
func IsAllowedStoreProfile(p Profile) bool {
	name := strings.TrimSpace(p.Name)
	if name == "" {
		return false
	}
	if isInternalStoreProfileName(name) {
		return true
	}
	return IsAllowedUserVendorProfile(p)
}

func isLocalProxyStubActiveValue(value string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(value)), "__local_proxy_")
}

// ParseModelBinding parses @model:Vendor/model-id bindings.
func ParseModelBinding(binding string) (vendorName, modelID string, ok bool) {
	value := strings.TrimSpace(binding)
	if !strings.HasPrefix(value, ModelBindingPrefix) {
		return "", "", false
	}
	rest := strings.TrimPrefix(value, ModelBindingPrefix)
	slash := strings.Index(rest, "/")
	if slash <= 0 || slash >= len(rest)-1 {
		return "", "", false
	}
	return rest[:slash], rest[slash+1:], true
}

type VendorModelHit struct {
	Vendor Profile
	Model  Model
}

func vendorKindRank(kind string) int {
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "subscription":
		return 0
	case "local":
		return 1
	default:
		return 2
	}
}

func isBuiltinSubscriptionVendorName(name string) bool {
	key := strings.ToLower(strings.TrimSpace(name))
	for _, def := range subscriptionVendorDefs {
		if strings.ToLower(def.Name) == key {
			return true
		}
	}
	return false
}

func defaultSubscriptionStoreProfile(def struct {
	SubscriptionProviderID string
	Name                   string
}) Profile {
	return NormalizeVendorProfile(Profile{
		Name:                   def.Name,
		Kind:                   "subscription",
		SubscriptionProviderID: def.SubscriptionProviderID,
		ModelAdapter:           "subscription",
	}, 0)
}

func defaultOllamaStoreProfile() Profile {
	return NormalizeVendorProfile(Profile{
		Name:          OllamaProfileName,
		Kind:          "local",
		LocalProvider: provider.OllamaProviderID,
		ModelAdapter:  "ollama",
		BaseURL:       "http://127.0.0.1:11434/v1",
		APIKey:        "ollama",
	}, 0)
}

func defaultCustomAPIStoreProfile() Profile {
	return NormalizeVendorProfile(Profile{
		Name:         CustomAPIProfileName,
		Kind:         "api",
		ModelAdapter: "manual",
	}, 0)
}

// FindStoreVendorProfile resolves a vendor by name with built-in precedence.
func FindStoreVendorProfile(s *Store, vendorName string) (Profile, bool) {
	if s == nil {
		return Profile{}, false
	}
	key := strings.ToLower(strings.TrimSpace(vendorName))
	if key == "" {
		return Profile{}, false
	}

	if isBuiltinSubscriptionVendorName(vendorName) {
		for _, def := range subscriptionVendorDefs {
			if strings.ToLower(def.Name) != key {
				continue
			}
			for _, p := range s.List {
				if p.Kind == "subscription" && strings.TrimSpace(p.SubscriptionProviderID) == def.SubscriptionProviderID {
					return p, true
				}
			}
			return defaultSubscriptionStoreProfile(def), true
		}
	}

	if strings.EqualFold(vendorName, OllamaProfileName) {
		for _, p := range s.List {
			if strings.EqualFold(p.Name, OllamaProfileName) && p.Kind == "local" {
				return p, true
			}
		}
		return defaultOllamaStoreProfile(), true
	}

	if strings.EqualFold(vendorName, CustomAPIProfileName) {
		for _, p := range s.List {
			if strings.EqualFold(p.Name, CustomAPIProfileName) && p.Kind == "api" {
				return p, true
			}
		}
		return defaultCustomAPIStoreProfile(), true
	}

	var matches []Profile
	for _, p := range s.List {
		if strings.EqualFold(strings.TrimSpace(p.Name), key) {
			matches = append(matches, p)
		}
	}
	if len(matches) == 0 {
		return Profile{}, false
	}
	best := matches[0]
	bestRank := vendorKindRank(best.Kind)
	for _, p := range matches[1:] {
		if r := vendorKindRank(p.Kind); r < bestRank {
			best = p
			bestRank = r
		}
	}
	return best, true
}

func isKnownSubscriptionProviderID(id string) bool {
	switch strings.TrimSpace(id) {
	case provider.ClaudeCodeProviderID, provider.CodexProviderID, provider.CopilotProviderID:
		return true
	default:
		return false
	}
}

func subscriptionDefaultAPIStyle(vendor Profile) apistyle.Style {
	switch strings.TrimSpace(vendor.SubscriptionProviderID) {
	case provider.CodexProviderID:
		return apistyle.OpenAIResponses
	case provider.CopilotProviderID:
		return apistyle.OpenAIChat
	default:
		return apistyle.Claude
	}
}

// FindVendorModel resolves a vendor/model pair, including subscription wire fallbacks.
func FindVendorModel(s *Store, vendorName, modelID string) (VendorModelHit, bool) {
	vendor, ok := FindStoreVendorProfile(s, vendorName)
	if !ok {
		return VendorModelHit{}, false
	}
	id := strings.ToLower(strings.TrimSpace(modelID))
	if id == "" {
		return VendorModelHit{}, false
	}
	for _, m := range vendor.Models {
		mid := strings.ToLower(strings.TrimSpace(m.ID))
		upstream := strings.ToLower(strings.TrimSpace(m.Model))
		if mid == id || upstream == id {
			if vendor.ModelDisabled(m.ID) {
				return VendorModelHit{}, false
			}
			return VendorModelHit{Vendor: vendor, Model: m}, true
		}
	}
	if strings.EqualFold(strings.TrimSpace(vendor.Kind), "subscription") {
		wire := strings.TrimSpace(modelID)
		if wire != "" && !strings.EqualFold(wire, "default") && !vendor.ModelDisabled(wire) {
			return VendorModelHit{
				Vendor: vendor,
				Model: NormalizeModelEntry(Model{
					ID:       wire,
					Label:    wire,
					Model:    wire,
					APIStyle: subscriptionDefaultAPIStyle(vendor),
				}, 0),
			}, true
		}
	}
	return VendorModelHit{}, false
}

// FindProviderModel resolves a fixed provider/model pair without going through
// @model binding strings.
func FindProviderModel(s *Store, providerID, modelID string) (VendorModelHit, bool) {
	if s == nil {
		return VendorModelHit{}, false
	}
	providerID = strings.TrimSpace(providerID)
	modelID = strings.TrimSpace(modelID)
	if providerID == "" || modelID == "" {
		return VendorModelHit{}, false
	}
	if s.GoogleOne && providerID == provider.GoogleOneProviderID {
		for _, m := range s.GoogleOneModels {
			if m.ID == modelID {
				return VendorModelHit{
					Vendor: Profile{Kind: "agent", Name: provider.GoogleOneVendorName},
					Model:  Model{ID: m.ID, Label: m.Label, Model: m.ID, APIStyle: "agy"},
				}, true
			}
		}
		return VendorModelHit{}, false
	}
	for _, p := range s.List {
		if ProviderIDFromStoreProfile(p) != providerID {
			continue
		}
		if hit, ok := FindVendorModel(s, p.Name, modelID); ok {
			return hit, true
		}
		for i, raw := range p.Models {
			m := NormalizeModelEntry(raw, i)
			if strings.EqualFold(strings.TrimSpace(m.Model), modelID) && !p.ModelDisabled(m.ID) {
				return VendorModelHit{Vendor: p, Model: m}, true
			}
		}
		if strings.EqualFold(modelID, "default") && len(p.Models) > 0 && !p.ModelDisabled(p.Models[0].ID) {
			return VendorModelHit{Vendor: p, Model: NormalizeModelEntry(p.Models[0], 0)}, true
		}
	}
	def := provider.DefinitionByID(providerID)
	if def.ID == "" {
		return VendorModelHit{}, false
	}
	return FindVendorModel(s, def.VendorName, modelID)
}

// MergeVendorModels merges fetched models into existing vendor models by id.
func MergeVendorModels(existing, fetched []Model) []Model {
	type key struct {
		id string
	}
	m := map[string]Model{}
	order := make([]string, 0, len(existing)+len(fetched))
	for _, raw := range existing {
		entry := NormalizeModelEntry(raw, 0)
		k := strings.ToLower(entry.ID)
		m[k] = entry
		order = append(order, k)
	}
	for _, raw := range fetched {
		incoming := NormalizeModelEntry(raw, 0)
		k := strings.ToLower(incoming.ID)
		if prev, ok := m[k]; ok {
			m[k] = Model{
				ID:       prev.ID,
				Label:    mergeModelLabel(prev, incoming),
				Model:    incoming.Model,
				APIStyle: firstStyle(prev.APIStyle, incoming.APIStyle),
				BaseURL:  firstNonEmpty(incoming.BaseURL, prev.BaseURL),
				APIKey:   firstNonEmpty(incoming.APIKey, prev.APIKey),
			}
		} else {
			m[k] = incoming
			order = append(order, k)
		}
	}
	out := make([]Model, 0, len(order))
	seen := map[string]struct{}{}
	for _, k := range order {
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, m[k])
	}
	sort.SliceStable(out, func(i, j int) bool {
		return modelSortLess(out[i], out[j])
	})
	return out
}

// ReplaceVendorModels normalizes and sorts a complete fetched model snapshot.
// Models missing from fetched are intentionally removed.
func ReplaceVendorModels(fetched []Model) []Model {
	return MergeVendorModels(nil, fetched)
}

type modelSortKey struct {
	Known       bool
	Version     []int
	FamilyRank  int
	VariantRank int
	Date        int
	ID          string
}

func modelSortLess(left, right Model) bool {
	a := modelSortKeyFor(left)
	b := modelSortKeyFor(right)
	if a.Known != b.Known {
		return a.Known
	}
	if cmp := compareModelVersion(a.Version, b.Version); cmp != 0 {
		return cmp > 0
	}
	if a.FamilyRank != b.FamilyRank {
		return a.FamilyRank < b.FamilyRank
	}
	if a.Date != b.Date {
		return a.Date > b.Date
	}
	if a.VariantRank != b.VariantRank {
		return a.VariantRank < b.VariantRank
	}
	return a.ID < b.ID
}

func modelSortKeyFor(model Model) modelSortKey {
	id := strings.ToLower(strings.TrimSpace(firstNonEmpty(model.ID, model.Model)))
	key := modelSortKey{
		FamilyRank:  99,
		VariantRank: 99,
		ID:          id,
	}
	if strings.HasPrefix(id, "gpt-") {
		key.Known = true
		key.Version, key.Date = modelVersionParts(id)
		key.FamilyRank = 0
		key.VariantRank = modelVariantRank(id)
		return key
	}
	if strings.HasPrefix(id, "claude-") {
		key.Known = true
		key.Version, key.Date = modelVersionParts(id)
		key.FamilyRank = claudeFamilyRank(id)
		key.VariantRank = modelVariantRank(id)
		return key
	}
	return key
}

func compareModelVersion(left, right []int) int {
	max := len(left)
	if len(right) > max {
		max = len(right)
	}
	for i := 0; i < max; i++ {
		a := 0
		if i < len(left) {
			a = left[i]
		}
		b := 0
		if i < len(right) {
			b = right[i]
		}
		if a != b {
			return a - b
		}
	}
	return 0
}

func modelVersionParts(id string) ([]int, int) {
	parts := strings.Split(id, "-")
	version := make([]int, 0, 2)
	date := 0
	for _, part := range parts {
		if strings.Contains(part, ".") {
			for _, sub := range strings.Split(part, ".") {
				if allDigits(sub) && len(version) < 2 {
					version = append(version, atoiDigits(sub))
				}
			}
			continue
		}
		if allDigits(part) {
			n := atoiDigits(part)
			if len(part) == 8 && n > date {
				date = n
				continue
			}
			if len(version) < 2 {
				version = append(version, n)
			}
		}
	}
	return version, date
}

func claudeFamilyRank(id string) int {
	switch {
	case strings.Contains(id, "-opus-"):
		return 0
	case strings.Contains(id, "-sonnet-"):
		return 1
	case strings.Contains(id, "-haiku-"):
		return 2
	default:
		return 99
	}
}

func modelVariantRank(id string) int {
	switch {
	case strings.Contains(id, "-mini"):
		return 20
	case strings.Contains(id, "-spark"):
		return 30
	default:
		return 0
	}
}

func allDigits(raw string) bool {
	if raw == "" {
		return false
	}
	for _, r := range raw {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func atoiDigits(raw string) int {
	out := 0
	for _, r := range raw {
		out = out*10 + int(r-'0')
	}
	return out
}

func mergeModelLabel(prev, incoming Model) string {
	prevLabel := strings.TrimSpace(prev.Label)
	incomingLabel := strings.TrimSpace(incoming.Label)
	if incomingLabel == "" {
		return prevLabel
	}
	if prevLabel == "" || modelLabelIsRawID(prevLabel, prev) {
		return incomingLabel
	}
	return prevLabel
}

func modelLabelIsRawID(label string, model Model) bool {
	value := strings.TrimSpace(label)
	return value != "" && (strings.EqualFold(value, strings.TrimSpace(model.ID)) || strings.EqualFold(value, strings.TrimSpace(model.Model)))
}

func isPlaceholderSubscriptionModelEntry(entry Model) bool {
	id := strings.ToLower(strings.TrimSpace(entry.ID))
	model := strings.ToLower(strings.TrimSpace(entry.Model))
	return model == "" || id == "default" || model == "default"
}

func pruneStaleBuiltinVendors(s *Store) bool {
	if s == nil {
		return false
	}
	before := len(s.List)
	filtered := s.List[:0]
	for _, p := range s.List {
		name := strings.TrimSpace(p.Name)
		if isBuiltinSubscriptionVendorName(name) && p.Kind != "subscription" {
			continue
		}
		if strings.EqualFold(name, OllamaProfileName) && strings.ToLower(strings.TrimSpace(p.Kind)) != "local" {
			continue
		}
		if strings.EqualFold(name, CustomAPIProfileName) && strings.ToLower(strings.TrimSpace(p.Kind)) != "api" {
			continue
		}
		filtered = append(filtered, p)
	}
	s.List = filtered
	return len(s.List) != before
}

func ensureDefaultSubscriptionVendors(s *Store) bool {
	if s == nil {
		return false
	}
	changed := pruneStaleBuiltinVendors(s)
	for _, def := range subscriptionVendorDefs {
		idx := -1
		for i, p := range s.List {
			if p.Kind == "subscription" && strings.TrimSpace(p.SubscriptionProviderID) == def.SubscriptionProviderID {
				idx = i
				break
			}
		}
		if idx < 0 {
			s.List = append(s.List, defaultSubscriptionStoreProfile(def))
			changed = true
			continue
		}
		p := &s.List[idx]
		if p.Name != def.Name {
			p.Name = def.Name
			changed = true
		}
		if p.Kind != "subscription" {
			p.Kind = "subscription"
			changed = true
		}
		if strings.TrimSpace(p.SubscriptionProviderID) != def.SubscriptionProviderID {
			p.SubscriptionProviderID = def.SubscriptionProviderID
			changed = true
		}
		if strings.TrimSpace(p.ModelAdapter) != "subscription" {
			p.ModelAdapter = "subscription"
			changed = true
		}
		if p.Models == nil {
			p.Models = []Model{}
			changed = true
		} else if len(p.Models) == 1 && isPlaceholderSubscriptionModelEntry(p.Models[0]) {
			p.Models = []Model{}
			changed = true
		}
	}
	return changed
}

func isOllamaBuiltinPlaceholderModel(entry Model) bool {
	id := strings.ToLower(strings.TrimSpace(entry.ID))
	model := strings.TrimSpace(entry.Model)
	label := strings.TrimSpace(entry.Label)
	if id == "default" {
		return true
	}
	return id == "llama3.2" && model == "llama3.2" && label == "Llama 3.2"
}

func pruneOllamaBuiltinPlaceholderModels(s *Store) bool {
	if s == nil {
		return false
	}
	var profile *Profile
	for i := range s.List {
		if strings.EqualFold(s.List[i].Name, OllamaProfileName) {
			profile = &s.List[i]
			break
		}
	}
	if profile == nil || len(profile.Models) == 0 {
		return false
	}
	before := len(profile.Models)
	kept := make([]Model, 0, len(profile.Models))
	for _, raw := range profile.Models {
		entry := NormalizeModelEntry(raw, 0)
		if isOllamaBuiltinPlaceholderModel(entry) {
			continue
		}
		kept = append(kept, entry)
	}
	if len(kept) == before {
		return false
	}
	profile.Models = kept
	if len(kept) == 0 {
		profile.Model = ""
	}
	return true
}

func stampModelsWithVendorConnection(models []Model, baseURL, apiKey string) []Model {
	url := strings.TrimSpace(baseURL)
	key := strings.TrimSpace(apiKey)
	out := make([]Model, len(models))
	for i, m := range models {
		entry := NormalizeModelEntry(m, i)
		if entry.BaseURL == "" {
			entry.BaseURL = url
		}
		if entry.APIKey == "" {
			entry.APIKey = key
		}
		out[i] = entry
	}
	return out
}

func ensureDefaultCustomAPIVendor(s *Store) bool {
	if s == nil {
		return false
	}
	changed := false
	customIdx := -1
	for i, p := range s.List {
		if strings.EqualFold(p.Name, CustomAPIProfileName) && p.Kind == "api" {
			customIdx = i
			break
		}
	}
	if customIdx < 0 {
		s.List = append(s.List, defaultCustomAPIStoreProfile())
		customIdx = len(s.List) - 1
		changed = true
	}
	profile := &s.List[customIdx]
	if profile.Name != CustomAPIProfileName {
		profile.Name = CustomAPIProfileName
		changed = true
	}
	if profile.Kind != "api" {
		profile.Kind = "api"
		changed = true
	}
	if strings.TrimSpace(profile.ModelAdapter) != "manual" {
		profile.ModelAdapter = "manual"
		changed = true
	}
	return changed
}

// EnsureDefaultOllamaProfile ensures built-in vendors exist and are normalized.
func EnsureDefaultOllamaProfile(s *Store) bool {
	if s == nil {
		return false
	}
	changed := ensureDefaultSubscriptionVendors(s)
	idx := -1
	for i, p := range s.List {
		if strings.EqualFold(p.Name, OllamaProfileName) {
			idx = i
			break
		}
	}
	defaults := defaultOllamaStoreProfile()
	if idx < 0 {
		s.List = append(s.List, defaults)
		changed = true
	} else {
		p := &s.List[idx]
		if p.Kind != "local" {
			p.Kind = "local"
			changed = true
		}
		if !strings.EqualFold(strings.TrimSpace(p.LocalProvider), provider.OllamaProviderID) {
			p.LocalProvider = provider.OllamaProviderID
			changed = true
		}
		if strings.TrimSpace(p.BaseURL) == "" {
			p.BaseURL = defaults.BaseURL
			changed = true
		}
		if strings.TrimSpace(p.APIKey) == "" {
			p.APIKey = defaults.APIKey
			changed = true
		}
		if strings.TrimSpace(p.ModelAdapter) != "ollama" {
			p.ModelAdapter = "ollama"
			changed = true
		}
		if pruneOllamaBuiltinPlaceholderModels(s) {
			changed = true
		}
	}
	if ensureDefaultCustomAPIVendor(s) {
		changed = true
	}
	return changed
}

// FinalizeDesktopStore applies desktop defaults and sanitization in-place.
func FinalizeDesktopStore(s *Store) {
	if s == nil {
		return
	}
	EnsureDefaultOllamaProfile(s)
	removedAgent := !s.GoogleOne && len(s.GoogleOneModels) > 0
	if !s.GoogleOne {
		s.GoogleOneModels = nil
		s.GoogleOneReset = 0
	}
	removedAPI := false
	s.List = slices.DeleteFunc(s.List, func(p Profile) bool {
		if isLegacyGeminiPreset(p) {
			removedAPI = true
			return true
		}
		return !IsAllowedStoreProfile(p)
	})
	pruneGeminiRoutes(s, removedAPI, removedAgent)
}

func isLegacyGeminiPreset(p Profile) bool {
	const endpoint = "https://generativelanguage.googleapis.com/v1beta"
	if p.Kind != "api" || p.Name != "Google Gemini" || p.ModelAdapter == "manual" || strings.TrimRight(p.BaseURL, "/") != endpoint {
		return false
	}
	// A named custom provider can mix endpoints. Preserve such configurations.
	for _, account := range p.Accounts {
		if strings.TrimRight(account.BaseURL, "/") != endpoint {
			return false
		}
	}
	return true
}

// Do not transfer Code Assist or preset routes to the personal account.
func pruneGeminiRoutes(s *Store, removedAPI, removedAgent bool) {
	s.Subscriptions = slices.DeleteFunc(s.Subscriptions, func(a SubscriptionAccount) bool {
		return a.ProviderID == "gemini-cli"
	})
	removed := func(id string) bool {
		return id == "gemini-cli" || (removedAPI && id == "google-gemini") || (removedAgent && id == provider.GoogleOneProviderID)
	}
	removedBackend := func(id string) bool {
		_, rest, _ := strings.Cut(id, "__")
		_, rest, _ = strings.Cut(rest, "__")
		providerID, _, ok := strings.Cut(rest, "__")
		return ok && removed(providerID)
	}
	s.RouteBackends = slices.DeleteFunc(s.RouteBackends, func(b RouteBackend) bool { return removedBackend(b.ID) })
	for i := range s.Routes {
		r := &s.Routes[i]
		r.BackendIDs = slices.DeleteFunc(r.BackendIDs, removedBackend)
	}
	s.Routes = slices.DeleteFunc(s.Routes, func(r SmartRoute) bool { return removed(r.ProviderID) })
	for i := range s.RoutingGroups {
		g := &s.RoutingGroups[i]
		g.Members = slices.DeleteFunc(g.Members, func(m RoutingGroupMember) bool {
			if !removed(m.ProviderID) {
				return false
			}
			if g.Pick == m.ID {
				g.Pick = ""
			}
			return true
		})
	}
}

// NormalizeDesktopStore normalizes all vendor profiles and applies desktop defaults.
func NormalizeDesktopStore(s *Store) *Store {
	if s == nil {
		s = emptyStore()
	}
	if s.Version == 0 {
		s.Version = StoreVersion
	}
	ensureProxyDefaults(s, s.Version)
	normalized := make([]Profile, len(s.List))
	for i, p := range s.List {
		normalized[i] = NormalizeVendorProfile(p, i)
	}
	s.List = normalized
	NormalizeRoutingGroups(s)
	FinalizeDesktopStore(s)
	return s
}

func normalizeDesktopStoreChanged(s *Store) bool {
	before, err := json.Marshal(s)
	if err != nil {
		NormalizeDesktopStore(s)
		return true
	}
	NormalizeDesktopStore(s)
	after, err := json.Marshal(s)
	if err != nil {
		return true
	}
	return !bytes.Equal(before, after)
}

// LoadDesktop loads profiles.json with desktop normalization applied.
func LoadDesktop() (*Store, error) {
	s, err := Load()
	if err != nil {
		return nil, err
	}
	return NormalizeDesktopStore(s), nil
}

// SaveDesktop persists a desktop-normalized store.
func SaveDesktop(s *Store) error {
	NormalizeDesktopStore(s)
	return Save(s)
}

// WithLockedDesktopStore performs a desktop-normalized read-modify-write
// transaction on profiles.json.
func WithLockedDesktopStore(fn func(*Store) (bool, error)) (*Store, error) {
	return WithLockedStore(func(s *Store) (bool, error) {
		normalizedChanged := normalizeDesktopStoreChanged(s)
		changed, err := fn(s)
		if err != nil {
			return false, err
		}
		if changed {
			normalizedChanged = normalizeDesktopStoreChanged(s) || normalizedChanged
		}
		return normalizedChanged || changed, nil
	})
}

// RemoveLocalProxyStubs drops ephemeral __local_proxy_* profiles.
func RemoveLocalProxyStubs(s *Store) {
	if s == nil {
		return
	}
	filtered := s.List[:0]
	for _, p := range s.List {
		if !isLocalProxyStubProfileName(p.Name) {
			filtered = append(filtered, p)
		}
	}
	s.List = filtered
}

// ResolveWireModelForIngress returns the selected model id and upstream wire model for proxy ingress.
func ResolveWireModelForIngress(hit VendorModelHit, parsedModelID string) (modelID, modelWire string) {
	modelID = strings.TrimSpace(parsedModelID)
	modelWire = strings.TrimSpace(firstNonEmpty(hit.Model.Model, hit.Model.ID, modelID))
	if modelWire == "" {
		modelWire = modelID
	}
	if modelID == "" {
		modelID = modelWire
	}
	return modelID, modelWire
}
