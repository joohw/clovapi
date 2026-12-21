package profile

import "testing"

func TestDirectProviderCount(t *testing.T) {
	const proxy = "http://127.0.0.1:7897"
	s := Store{List: []Profile{
		{Name: "mixed", Kind: "api", BaseURL: "https://example.com", OutboundProxy: proxy,
			Models: []Model{{ID: "first"}, {ID: "second"}}, Accounts: []APIAccount{{ID: "a", OutboundProxy: "direct"}, {ID: "b"}, {ID: "c", OutboundProxy: "direct"}}},
		{Name: "proxied", Kind: "api", BaseURL: "https://example.org", OutboundProxy: proxy, Models: []Model{{ID: "one"}}},
		{Name: "local", Kind: "local", BaseURL: "http://127.0.0.1:11434", Models: []Model{{ID: "local"}}},
		{Name: "empty", Kind: "api", OutboundProxy: "direct"},
	}}
	if n := s.DirectProviderCount(); n != 2 {
		t.Fatalf("got %d, want mixed and local", n)
	}
	s.Proxy.OutboundDisabled = true
	if n := s.DirectProviderCount(); n != 3 {
		t.Fatalf("got %d with proxy disabled, want 3", n)
	}
}
