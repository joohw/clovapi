package provider

import (
	"net"
	"net/url"
	"strconv"
	"strings"
	"unicode"

	"github.com/clovapi/switcher/internal/apistyle"
)

const (
	ClaudeCodeProviderID = "claude-code"
	CodexProviderID      = "codex"
	OllamaProviderID     = "ollama"
	CustomAPIProviderID  = "custom"

	ClaudeCodeVendorName = "Claude Subscription"
	CodexVendorName      = "Codex Subscription"
	OllamaVendorName     = "Ollama"
	CustomAPIVendorName  = "Custom API"
)

type Definition struct {
	ID                     string
	VendorName             string
	Kind                   string
	SubscriptionProviderID string
	LocalProvider          string
}

type Preset struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	BaseURL      string `json:"baseUrl"`
	APIStyle     string `json:"apiStyle"`
	DefaultModel string `json:"defaultModel,omitempty"`
	ModelAdapter string `json:"modelAdapter,omitempty"`
}

type Ingress struct {
	Unified    bool
	ProviderID string
	ModelID    string
	APIStyle   string
	PathSuffix string
}

var registry = []Definition{
	{ID: ClaudeCodeProviderID, VendorName: ClaudeCodeVendorName, Kind: "subscription", SubscriptionProviderID: ClaudeCodeProviderID},
	{ID: CodexProviderID, VendorName: CodexVendorName, Kind: "subscription", SubscriptionProviderID: CodexProviderID},
	{ID: OllamaProviderID, VendorName: OllamaVendorName, Kind: "local", LocalProvider: OllamaProviderID},
	{ID: CustomAPIProviderID, VendorName: CustomAPIVendorName, Kind: "api"},
}

var presets = []Preset{
	{ID: "openai", Name: "OpenAI", BaseURL: "https://api.openai.com/v1", APIStyle: string(apistyle.OpenAIResponses), DefaultModel: "gpt-4.1", ModelAdapter: "openai-compatible"},
	{ID: "anthropic", Name: "Anthropic", BaseURL: "https://api.anthropic.com", APIStyle: string(apistyle.Claude), DefaultModel: "claude-sonnet-4-5", ModelAdapter: "openai-compatible"},
	{ID: "gemini", Name: "Google Gemini", BaseURL: "https://generativelanguage.googleapis.com/v1beta", APIStyle: string(apistyle.Gemini), DefaultModel: "gemini-2.5-pro", ModelAdapter: "openai-compatible"},
	{ID: "deepseek", Name: "DeepSeek", BaseURL: "https://api.deepseek.com/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "deepseek-chat", ModelAdapter: "openai-compatible"},
	{ID: "kimi", Name: "Kimi (Moonshot)", BaseURL: "https://api.moonshot.cn/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "kimi-k2.5", ModelAdapter: "openai-compatible"},
	{ID: "glm", Name: "Zhipu GLM", BaseURL: "https://open.bigmodel.cn/api/paas/v4", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "glm-4.7", ModelAdapter: "openai-compatible"},
	{ID: "ark", Name: "Volcengine Ark", BaseURL: "https://ark.cn-beijing.volces.com/api/v3", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "doubao-seed-1-6", ModelAdapter: "openai-compatible"},
	{ID: "qwen", Name: "Qwen (DashScope)", BaseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "qwen3-coder-plus", ModelAdapter: "openai-compatible"},
	{ID: "openrouter", Name: "OpenRouter", BaseURL: "https://openrouter.ai/api/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "anthropic/claude-sonnet-4", ModelAdapter: "openai-compatible"},
	{ID: "siliconflow", Name: "SiliconFlow", BaseURL: "https://api.siliconflow.cn/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "deepseek-ai/DeepSeek-V3", ModelAdapter: "openai-compatible"},
	{ID: "groq", Name: "Groq", BaseURL: "https://api.groq.com/openai/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "llama-3.3-70b-versatile", ModelAdapter: "openai-compatible"},
	{ID: "xai", Name: "xAI Grok", BaseURL: "https://api.x.ai/v1", APIStyle: string(apistyle.OpenAIChat), DefaultModel: "grok-3", ModelAdapter: "openai-compatible"},
}

func Registry() []Definition {
	out := make([]Definition, len(registry))
	copy(out, registry)
	return out
}

func Presets() []Preset {
	out := make([]Preset, len(presets))
	copy(out, presets)
	return out
}

func FixedProviderIDs() []string {
	out := make([]string, 0, len(registry))
	for _, d := range registry {
		out = append(out, d.ID)
	}
	return out
}

func IsFixedProviderID(providerID string) bool {
	return DefinitionByID(providerID).ID != ""
}

func DefinitionByID(providerID string) Definition {
	id := strings.TrimSpace(providerID)
	for _, d := range registry {
		if d.ID == id {
			return d
		}
	}
	return Definition{}
}

func VendorNameFromProviderID(providerID string) string {
	return DefinitionByID(providerID).VendorName
}

func ProviderIDFromVendorName(vendorName string) string {
	name := strings.ToLower(strings.TrimSpace(vendorName))
	for _, d := range registry {
		if strings.ToLower(d.VendorName) == name {
			return d.ID
		}
	}
	return ""
}

// Slug converts an arbitrary provider display name into a deterministic URL-safe
// provider identifier used in unified model IDs (`provider/model`).
func Slug(name string) string {
	if id := ProviderIDFromVendorName(name); id != "" {
		return id
	}
	var b strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(strings.TrimSpace(name)) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' || r == '.' {
			b.WriteRune(r)
			lastDash = false
		} else if unicode.IsLetter(r) || unicode.IsNumber(r) {
			b.WriteRune(r)
			lastDash = false
		} else if b.Len() > 0 && !lastDash {
			b.WriteByte('-')
			lastDash = true
		}
	}
	out := strings.Trim(b.String(), "-.")
	return out
}

func BuildUnifiedProxyBaseURL(host string, port int) string {
	host = strings.TrimSpace(host)
	if host == "" {
		host = "127.0.0.1"
	}
	if port == 0 {
		port = 27483
	}
	return "http://" + net.JoinHostPort(host, strconv.Itoa(port)) + "/v1"
}

func BuildProxyIngressBaseURL(host string, port int, providerID string) string {
	host = strings.TrimSpace(host)
	if host == "" {
		host = "127.0.0.1"
	}
	if port == 0 {
		port = 27483
	}
	base := "http://" + net.JoinHostPort(host, strconv.Itoa(port)) + "/" + strings.TrimSpace(providerID)
	return strings.TrimRight(base, "/") + "/v1"
}

func ParseProxyIngressPath(pathname string) (Ingress, bool) {
	pathname = normalizeProxyIngressPath(pathname)
	if ingress, ok := parseUnifiedIngressPath(pathname); ok {
		return ingress, true
	}

	parts := strings.Split(strings.TrimPrefix(pathname, "/"), "/")
	if len(parts) >= 4 && strings.ToLower(parts[3]) == "v1" {
		return parseLegacyProxyIngressParts(parts)
	}
	if len(parts) < 2 || strings.ToLower(parts[1]) != "v1" {
		return Ingress{}, false
	}
	providerID, err := url.PathUnescape(parts[0])
	if err != nil {
		return Ingress{}, false
	}
	providerID = strings.TrimSpace(providerID)
	if providerID == "" || strings.Contains(providerID, "/") || strings.HasPrefix(providerID, "__") {
		return Ingress{}, false
	}
	pathSuffix := "/"
	if len(parts) > 2 {
		pathSuffix = "/" + strings.Join(parts[2:], "/")
	}
	apiStyle := apiStyleFromPathSuffix(pathSuffix)
	if apiStyle == "" {
		return Ingress{}, false
	}
	return Ingress{ProviderID: providerID, APIStyle: apiStyle, PathSuffix: pathSuffix}, true
}

func parseUnifiedIngressPath(pathname string) (Ingress, bool) {
	trimmed := "/" + strings.TrimLeft(strings.TrimSpace(pathname), "/")
	lower := strings.ToLower(trimmed)

	// /v1beta/models/{model}:generateContent (Gemini SDK convention)
	if strings.HasPrefix(lower, "/v1beta/models/") {
		pathSuffix := "/models/" + trimmed[len("/v1beta/models/"):]
		if apiStyle := apiStyleFromPathSuffix(pathSuffix); apiStyle == apistyle.Gemini.String() {
			return Ingress{
				Unified:    true,
				ModelID:    geminiModelFromPath(pathSuffix),
				APIStyle:   apiStyle,
				PathSuffix: pathSuffix,
			}, true
		}
	}

	// /v1/{endpoint} or /{endpoint}
	var pathSuffix string
	switch {
	case lower == "/v1" || lower == "/v1/":
		return Ingress{}, false
	case strings.HasPrefix(lower, "/v1/"):
		pathSuffix = trimmed[len("/v1"):]
	default:
		pathSuffix = trimmed
	}

	apiStyle := apiStyleFromPathSuffix(pathSuffix)
	if apiStyle == "" {
		return Ingress{}, false
	}
	var modelID string
	if apiStyle == apistyle.Gemini.String() {
		modelID = geminiModelFromPath(pathSuffix)
	}
	return Ingress{
		Unified:    true,
		ModelID:    modelID,
		APIStyle:   apiStyle,
		PathSuffix: pathSuffix,
	}, true
}

func geminiModelFromPath(pathSuffix string) string {
	p := strings.Trim(strings.TrimSpace(pathSuffix), "/")
	if !strings.HasPrefix(strings.ToLower(p), "models/") {
		return ""
	}
	rest := p[len("models/"):]
	if idx := strings.Index(rest, ":"); idx >= 0 {
		rest = rest[:idx]
	}
	decoded, err := url.PathUnescape(rest)
	if err == nil && strings.TrimSpace(decoded) != "" {
		return strings.TrimSpace(decoded)
	}
	return strings.TrimSpace(rest)
}

func parseLegacyProxyIngressParts(parts []string) (Ingress, bool) {
	providerID, err := url.PathUnescape(parts[0])
	if err != nil {
		return Ingress{}, false
	}
	modelID, err := url.PathUnescape(parts[1])
	if err != nil {
		return Ingress{}, false
	}
	apiStyle, err := url.PathUnescape(parts[2])
	if err != nil {
		return Ingress{}, false
	}
	normalizedAPIStyle, err := apistyle.Parse(apiStyle)
	if err != nil {
		return Ingress{}, false
	}
	pathSuffix := "/"
	if len(parts) > 4 {
		pathSuffix = "/" + strings.Join(parts[4:], "/")
	}
	if strings.TrimSpace(providerID) == "" || strings.TrimSpace(modelID) == "" || strings.TrimSpace(apiStyle) == "" {
		return Ingress{}, false
	}
	return Ingress{ProviderID: strings.TrimSpace(providerID), ModelID: modelID, APIStyle: normalizedAPIStyle.String(), PathSuffix: pathSuffix}, true
}

// normalizeProxyIngressPath collapses /v1/v1/ from Anthropic clients whose base URL already ends with /v1.
func normalizeProxyIngressPath(pathname string) string {
	for strings.Contains(pathname, "/v1/v1/") {
		pathname = strings.ReplaceAll(pathname, "/v1/v1/", "/v1/")
	}
	if strings.HasSuffix(pathname, "/v1/v1") {
		pathname = strings.TrimSuffix(pathname, "/v1")
	}
	return pathname
}

func apiStyleFromPathSuffix(pathSuffix string) string {
	p := strings.ToLower(strings.TrimSpace(pathSuffix))
	if p == "" || p == "/" {
		return ""
	}
	switch {
	case p == "/messages" || strings.HasPrefix(p, "/messages/"):
		return apistyle.Claude.String()
	case p == "/responses" || strings.HasPrefix(p, "/responses/"):
		return apistyle.OpenAIResponses.String()
	case p == "/chat/completions" || strings.HasPrefix(p, "/chat/completions/"):
		return apistyle.OpenAIChat.String()
	case strings.HasPrefix(p, "/models/") && (strings.Contains(p, ":generatecontent") || strings.Contains(p, ":streamgeneratecontent")):
		return apistyle.Gemini.String()
	case p == "/models" || strings.HasPrefix(p, "/models/"):
		return apistyle.OpenAIResponses.String()
	default:
		return ""
	}
}
