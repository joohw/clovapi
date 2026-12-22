package proxyresolve

import (
	"errors"
	"fmt"
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/profile"
)

var ErrBindingResolutionLost = errors.New("model binding vanished after resolving route")

// ForwardRoute holds outbound connection details resolved from persisted profiles (contains secrets — never marshal/log).
type ForwardRoute struct {
	ProviderID     string
	ModelID        string
	BackendID      string
	SourceType     string
	SourceID       string
	SourceLabel    string
	GroupID        string
	GroupStrategy  string
	IngressStyle   apistyle.Style
	EgressStyle    apistyle.Style
	EffectiveModel string
	Source         string

	CredentialRef  string
	APIKey         string // credential material
	AccountID      string // ChatGPT account id for Codex subscription upstream
	OutboundProxy  string // effective outbound proxy choice ("", "direct", or proxy URL)
	BaseNormalized string // trailing-slash trimmed base URL
	UpstreamURL    string // JoinURL(BaseNormalized, pathSuffix) computed like ResolveIngressContext
}

// ResolveForwardRoute reuses IngressContext routing and attaches credentials needed for outbound HTTP calls.
func ResolveForwardRoute(store *profile.Store, providerID, modelID, ingressAPIStr string) (ForwardRoute, error) {
	routes, err := ResolveForwardRoutes(store, providerID, modelID, ingressAPIStr)
	if err != nil {
		return ForwardRoute{}, err
	}
	if len(routes) == 0 {
		return ForwardRoute{}, ErrBindingResolutionLost
	}
	return routes[0], nil
}

// ResolveForwardRoutes returns all matching route candidates ordered by store
// backend preference. The first route preserves ResolveForwardRoute behavior.
func ResolveForwardRoutes(store *profile.Store, providerID, modelID, ingressAPIStr string) ([]ForwardRoute, error) {
	ctx, err := ResolveIngressContext(store, providerID, modelID, ingressAPIStr)
	if err != nil {
		return nil, err
	}
	flats := store.FlatProfilesForProviderModel(ctx.ProviderID, ctx.ModelID)
	if len(flats) == 0 {
		return nil, ErrBindingResolutionLost
	}
	routes := make([]ForwardRoute, 0, len(flats))
	for _, flat := range flats {
		route, ok := forwardRouteFromFlat(ctx, flat)
		if ok {
			routes = append(routes, route)
		}
	}
	if len(routes) == 0 {
		return nil, ErrBindingResolutionLost
	}
	return routes, nil
}

// ResolveUnifiedForwardRoutes resolves an aggregate gateway model identifier
// (`provider/model` or bare `model`/alias) across all configured backends.
func ResolveUnifiedForwardRoutes(store *profile.Store, requestedModel, ingressAPIStr string, pathSuffixHints ...string) ([]ForwardRoute, error) {
	if store == nil {
		return nil, fmt.Errorf("store unavailable")
	}
	ingress, err := apistyle.Parse(ingressAPIStr)
	if err != nil {
		return nil, err
	}
	requested := strings.TrimSpace(requestedModel)
	if requested == "" {
		return nil, fmt.Errorf("model is required")
	}

	resolvedProviderID, resolvedModelID, flats := store.FlatProfilesForUnifiedModel(requested)
	if len(flats) == 0 {
		// If the caller explicitly targeted `provider/model` and that provider
		// is an unauthenticated subscription, surface ErrSubscriptionUpstreamNotReady.
		if prefix, rest, hasSlash := strings.Cut(requested, "/"); hasSlash && store.HasProviderID(prefix) {
			if _, ctxErr := ResolveIngressContext(store, strings.TrimSpace(prefix), strings.TrimSpace(rest), ingressAPIStr, pathSuffixHints...); errors.Is(ctxErr, ErrSubscriptionUpstreamNotReady) {
				return nil, ErrSubscriptionUpstreamNotReady
			}
		}
		return nil, fmt.Errorf("model %q not resolved in configured providers", requested)
	}

	var pathHint string
	if len(pathSuffixHints) > 0 {
		pathHint = strings.TrimSpace(pathSuffixHints[0])
	}

	var matchedGroup profile.RoutingGroup
	var hasMatchedGroup bool
	if resolvedProviderID == "group" && resolvedModelID != "" {
		matchedGroup, hasMatchedGroup = store.FindRoutingGroup(resolvedModelID)
	}

	routes := make([]ForwardRoute, 0, len(flats))
	for _, flat := range flats {
		pid := resolvedProviderID
		mid := resolvedModelID
		if p, m, ok := strings.Cut(strings.TrimSpace(flat.Name), "/"); ok && p != "" {
			pid = p
			if m != "" {
				mid = m
			}
		}
		egress := flat.APIStyle
		if egress == "" {
			egress = ingress
		}
		src := sourceFromProfile(&flat)
		suffix := UpstreamPathSuffix(egress, src)
		if pathHint != "" && egress == apistyle.Gemini {
			suffix = pathHint
		}
		ctx := IngressContext{
			ProviderID:   pid,
			ModelID:      mid,
			IngressStyle: ingress,
			EgressStyle:  egress,
			PathSuffix:   suffix,
		}
		if route, ok := forwardRouteFromFlat(ctx, flat); ok {
			if hasMatchedGroup {
				route.GroupID = matchedGroup.ID
				route.GroupStrategy = matchedGroup.Strategy
			}
			routes = append(routes, route)
		}
	}
	if len(routes) == 0 {
		return nil, ErrBindingResolutionLost
	}
	return routes, nil
}

func forwardRouteFromFlat(ctx IngressContext, flat profile.Profile) (ForwardRoute, bool) {
	effModel := strings.TrimSpace(flat.Model)
	if effModel == "" {
		return ForwardRoute{}, false
	}
	egress := flat.APIStyle
	if egress == "" {
		egress = ctx.EgressStyle
	}
	src := sourceFromProfile(&flat)
	suffix := ctx.PathSuffix
	if suffix == "" || egress != ctx.EgressStyle {
		suffix = UpstreamPathSuffix(egress, src)
	}
	providerID := ctx.ProviderID
	if p, _, ok := strings.Cut(strings.TrimSpace(flat.Name), "/"); ok && p != "" {
		providerID = p
	}
	route := ForwardRoute{
		ProviderID:     providerID,
		ModelID:        ctx.ModelID,
		BackendID:      strings.TrimSpace(flat.RouteBackendID),
		SourceType:     strings.TrimSpace(flat.RouteSourceType),
		SourceID:       strings.TrimSpace(flat.RouteSourceID),
		SourceLabel:    strings.TrimSpace(flat.RouteSourceLabel),
		IngressStyle:   ctx.IngressStyle,
		EgressStyle:    egress,
		EffectiveModel: effModel,
		Source:         src,
		CredentialRef:  flat.CredentialRef,
		APIKey:         strings.TrimSpace(flat.APIKey),
		AccountID:      strings.TrimSpace(flat.AccountID),
		OutboundProxy:  strings.TrimSpace(flat.OutboundProxy),
		BaseNormalized: NormalizeBaseURL(flat.BaseURL),
		UpstreamURL:    JoinURL(NormalizeBaseURL(flat.BaseURL), suffix),
	}
	if src == GoogleOneAgent {
		route.UpstreamURL = ""
	}
	return route, true
}
