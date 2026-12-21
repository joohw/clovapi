package usage

import "strings"

const (
	TemplateAuto      = "auto"
	TemplateBalance   = "balance"
	TemplateTokenPlan = "token_plan"
)

// SupportsVendorUsage reports whether baseURL + templateType has a built-in quota/balance query.
func SupportsVendorUsage(baseURL, templateType string) bool {
	baseURL = strings.TrimSpace(baseURL)
	if baseURL == "" {
		return false
	}
	templateType = strings.ToLower(strings.TrimSpace(templateType))
	if templateType == "" {
		templateType = TemplateAuto
	}
	switch templateType {
	case TemplateBalance, TemplateTokenPlan:
		return true
	case TemplateAuto:
		if _, ok := detectCodingPlanProvider(baseURL); ok {
			return true
		}
		_, ok := detectBalanceProvider(baseURL)
		return ok
	default:
		return false
	}
}

// QueryVendorUsage resolves API vendor quota using cc-switch-compatible template routing.
func QueryVendorUsage(baseURL, apiKey, templateType string) Result {
	return QueryVendorUsageWithProxy(baseURL, apiKey, templateType, "")
}

// QueryVendorUsageWithProxy resolves API vendor quota using an explicit outbound proxy.
func QueryVendorUsageWithProxy(baseURL, apiKey, templateType, outboundProxy string) Result {
	baseURL = strings.TrimSpace(baseURL)
	apiKey = strings.TrimSpace(apiKey)
	templateType = strings.ToLower(strings.TrimSpace(templateType))
	if templateType == "" {
		templateType = TemplateAuto
	}

	switch templateType {
	case TemplateBalance:
		return queryBalanceWithProxy(baseURL, apiKey, outboundProxy)
	case TemplateTokenPlan:
		res := queryCodingPlanWithProxy(baseURL, apiKey, outboundProxy)
		if res.Success {
			res.Data = TiersToUsageData(res.Tiers)
		}
		return res
	case TemplateAuto:
		if provider, ok := detectCodingPlanProvider(baseURL); ok {
			res := queryCodingPlanWithProxy(baseURL, apiKey, outboundProxy)
			if provider == codingPlanOpenCodeGo {
				return res
			}
			if res.Success {
				res.Data = TiersToUsageData(res.Tiers)
				return res
			}
		}
		if _, ok := detectBalanceProvider(baseURL); ok {
			return queryBalanceWithProxy(baseURL, apiKey, outboundProxy)
		}
		return Result{
			Success: false,
			Kind:    "unsupported",
			Error:   "No built-in balance or coding-plan endpoint for this base URL",
		}
	default:
		return Result{
			Success: false,
			Kind:    "unsupported",
			Error:   "Unsupported usage template: " + templateType,
		}
	}
}
