package proxy

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/provider"
)

func (s *Server) serveIngressModels(w http.ResponseWriter, r *http.Request, ingress provider.Ingress, store *profile.Store) {
	if store != nil && store.GoogleOne && !localAgentRequest(r) {
		visible := *store
		visible.GoogleOne = false
		store = &visible
	}
	var body string
	if ingress.Unified {
		body = buildAggregateModelsListBody(store)
	} else {
		body = buildModelsListBody(ingress.ProviderID, ingress.ModelID, store)
	}
	w.Header().Set("content-type", "application/json")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write([]byte(body))
	}
}

func buildModelsListBody(providerID, modelID string, store *profile.Store) string {
	ids := vendorModelIDs(providerID, modelID, store)
	rows := make([]map[string]string, 0, len(ids))
	for _, id := range ids {
		rows = append(rows, map[string]string{"id": id, "object": "model", "owned_by": "clovapi"})
	}
	return marshalModelsList(rows)
}

func buildAggregateModelsListBody(store *profile.Store) string {
	rows := make([]map[string]string, 0)
	if store == nil {
		return marshalModelsList(rows)
	}
	seen := map[string]bool{}
	add := func(providerID, modelID string) {
		providerID = strings.TrimSpace(providerID)
		modelID = strings.TrimSpace(modelID)
		if providerID == "" || modelID == "" {
			return
		}
		unified := providerID + "/" + modelID
		key := strings.ToLower(unified)
		if seen[key] {
			return
		}
		seen[key] = true
		rows = append(rows, map[string]string{
			"id":       unified,
			"object":   "model",
			"owned_by": "clovapi:" + providerID,
		})
	}
	for _, g := range store.RoutingGroups {
		if !g.Enabled {
			continue
		}
		hasMember := false
		for _, m := range g.Members {
			if m.Enabled {
				hasMember = true
				break
			}
		}
		if hasMember {
			add("group", g.ID)
		}
	}
	for _, backend := range store.DerivedRouteBackends() {
		if !backend.Enabled {
			continue
		}
		add(backend.ProviderID, backend.ModelID)
	}
	for _, p := range store.List {
		if strings.HasPrefix(strings.TrimSpace(p.Name), "__") {
			continue
		}
		providerID := strings.TrimSpace(profile.ProviderIDFromStoreProfile(p))
		if providerID == "" {
			continue
		}
		if len(p.Models) == 0 && strings.TrimSpace(p.Model) != "" {
			if !p.ModelDisabled(p.Model) {
				add(providerID, p.Model)
			}
		}
	}
	return marshalModelsList(rows)
}

func marshalModelsList(rows []map[string]string) string {
	data, _ := json.Marshal(map[string]any{"object": "list", "data": rows})
	return string(data)
}

func vendorModelIDs(providerID, modelID string, store *profile.Store) []string {
	seen := map[string]bool{}
	var ids []string
	add := func(id string) {
		id = strings.TrimSpace(id)
		if id == "" || seen[id] || (store != nil && store.ModelDisabled(providerID, id)) {
			return
		}
		seen[id] = true
		ids = append(ids, id)
	}
	if store != nil {
		if store.GoogleOne && providerID == provider.GoogleOneProviderID {
			for _, m := range store.GoogleOneModels {
				add(m.ID)
			}
			return ids
		}
		for _, p := range store.List {
			if !strings.EqualFold(profile.ProviderIDFromStoreProfile(p), strings.TrimSpace(providerID)) {
				continue
			}
			for i, raw := range p.Models {
				m := profile.NormalizeModelEntry(raw, i)
				add(m.ID)
			}
			if len(p.Models) == 0 {
				add(p.Model)
			}
			break
		}
	}
	if len(ids) == 0 {
		add(modelID)
	}
	return ids
}
