package proxy

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

func TestDecisionGateway(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })
	styles := []struct {
		style                        apistyle.Style
		path, base, input, questions string
	}{
		{apistyle.Decision, "/v1/decisions", "/v1", "input", `[{"type":"predicate","name":"red","instructions":"Is red?"}]`},
		{apistyle.GeminiDecision, "/v1beta/decisions", "/v1beta", "input", `{"red":{"type":"noul","instructions":"Is red?"}}`},
		{apistyle.SystemOne, "/v1/systemone", "/v1", "state", `{"red":{"type":"noul","instructions":"Is red?"}}`},
	}
	for _, dst := range styles {
		t.Run(dst.style.String(), func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != dst.path || r.Method != "POST" {
					t.Errorf("unexpected %s %s", r.Method, r.URL)
				}
				if dst.style == apistyle.GeminiDecision {
					if r.Header.Get("x-goog-api-key") != "key" || r.Header.Get("Authorization") != "" {
						t.Error("incorrect Gemini headers")
					}
				} else if r.Header.Get("Authorization") != "Bearer key" {
					t.Error("incorrect bearer auth")
				}
				var req map[string]any
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					t.Error(err)
					return
				}
				if req[dst.input] == "bad" {
					w.WriteHeader(422)
					w.Write([]byte(`{"error":"invalid criteria"}`))
					return
				}
				if req[dst.input] != "red" || req["model"] != "wire" {
					t.Errorf("wrong request: %v", req)
				}
				w.Header().Set("Content-Type", "application/json")
				if dst.style == apistyle.Decision {
					if _, ok := req["questions"].([]any); !ok {
						t.Error("expected list")
					}
					w.Write([]byte(`{"model":"wire","answers":[{"type":"predicate","name":"red","probability":0.9}]}`))
				} else {
					qs, ok := req["questions"].(map[string]any)
					if !ok || len(qs) != 1 {
						t.Error("expected named question")
						return
					}
					for k := range qs {
						w.Write([]byte(`{"model":"wire","answers":{"` + k + `":{"type":"noul","noul":0.9,"confidence":0.9}}}`))
					}
				}
			}))
			defer upstream.Close()
			cfg := profile.ProxyConfig{Host: "127.0.0.1", Port: 27483}
			if err := profile.SaveDesktop(&profile.Store{Proxy: cfg, List: []profile.Profile{{
				Name: "TypeSafe", Kind: "api", BaseURL: upstream.URL + dst.base, APIKey: "key", APIStyle: dst.style, OutboundProxy: "direct",
				Models: []profile.Model{{ID: "alias", Model: "wire", APIStyle: dst.style}},
			}}}); err != nil {
				t.Fatal(err)
			}
			srv := NewServer(cfg)
			failure := httptest.NewRecorder()
			srv.Server.Handler.ServeHTTP(failure, httptest.NewRequest("POST", "/v1/decisions", strings.NewReader(`{"model":"typesafe/alias","input":"bad","questions":[{"type":"predicate","instructions":"Red?"}]}`)))
			if failure.Code != 422 || failure.Body.String() != `{"error":"invalid criteria"}` {
				t.Fatalf("unexpected upstream error %d %s", failure.Code, failure.Body.String())
			}
			for _, src := range styles {
				for _, prefix := range []string{"", "/typesafe"} {
					model := "alias"
					if prefix == "" {
						model = "typesafe/alias"
					}
					req := httptest.NewRequest("POST", prefix+src.path, strings.NewReader(`{"model":"`+model+`","`+src.input+`":"red","questions":`+src.questions+`}`))
					rec := httptest.NewRecorder()
					srv.Server.Handler.ServeHTTP(rec, req)
					want := `"noul":0.9`
					if src.style == apistyle.Decision {
						want = `"probability":0.9`
					}
					if rec.Code != 200 || !strings.Contains(rec.Body.String(), want) || !strings.Contains(rec.Body.String(), `"red"`) {
						t.Errorf("%s%s: %d %s", prefix, src.path, rec.Code, rec.Body.String())
					}
				}
			}
			rec := httptest.NewRecorder()
			srv.Server.Handler.ServeHTTP(rec, httptest.NewRequest("POST", "/v1/chat/completions", strings.NewReader(`{"model":"typesafe/alias","messages":[]}`)))
			if rec.Code != 400 {
				t.Errorf("chat to decision: %d", rec.Code)
			}
		})
	}
}
