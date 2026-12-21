package netproxy

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestObserveRouteHTTP2Reuse(t *testing.T) {
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	server.EnableHTTP2 = true
	server.StartTLS()
	defer server.Close()
	client := buildClient("direct", 0)
	defer client.CloseIdleConnections()
	transport := client.Transport.(*routeTransport)
	transport.TLSClientConfig.RootCAs = server.Client().Transport.(*http.Transport).TLSClientConfig.RootCAs
	for i := 1; i <= 2; i++ {
		req, err := http.NewRequest("GET", server.URL, nil)
		if err != nil {
			t.Fatal(err)
		}
		calls := 0
		req = ObserveRoute(req, func(endpoint string) {
			calls++
			if endpoint != "" {
				t.Error("unexpected proxy")
			}
		})
		resp, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.ProtoMajor != 2 || calls != 1 {
			t.Fatalf("request %d: %s, observed %d times", i, resp.Proto, calls)
		}
	}
}
