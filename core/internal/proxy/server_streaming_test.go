package proxy

import (
	"bufio"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/provider"
)

func TestDeclaredSSEForwardsShortFirstEventBeforeUpstreamCompletes(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	release := make(chan struct{})
	var releaseOnce sync.Once
	releaseUpstream := func() { releaseOnce.Do(func() { close(release) }) }
	defer releaseUpstream()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"id\":\"x\",\"model\":\"small-model\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"}}]}\n\n")
		w.(http.Flusher).Flush()
		select {
		case <-release:
		case <-r.Context().Done():
		}
		fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer upstream.Close()
	s := NewServer(profile.ProxyConfig{Host: "127.0.0.1"})
	store := &profile.Store{Version: profile.StoreVersion, List: []profile.Profile{{
		Name: profile.CustomAPIProfileName, Kind: "api", APIStyle: apistyle.OpenAIChat, BaseURL: upstream.URL, APIKey: "test-only",
		Models: []profile.Model{{ID: "small-model", Model: "small-model", APIStyle: apistyle.OpenAIChat}},
	}}}
	if err := profile.SaveDesktop(store); err != nil {
		t.Fatal(err)
	}
	proxyServer := httptest.NewServer(s.Server.Handler)
	defer proxyServer.Close()
	firstEvent := make(chan error, 1)
	finished := make(chan error, 1)
	go func() {
		resp, err := http.Post(proxyServer.URL+"/"+provider.CustomAPIProviderID+"/v1/chat/completions", "application/json", strings.NewReader(`{"model":"small-model","messages":[{"role":"user","content":"test"}],"stream":true}`))
		if err != nil {
			firstEvent <- err
			return
		}
		defer resp.Body.Close()
		scanner := bufio.NewScanner(resp.Body)
		started := false
		for scanner.Scan() {
			if !started && strings.Contains(scanner.Text(), "hello") {
				started = true
				firstEvent <- nil
			}
			if started && strings.Contains(scanner.Text(), "[DONE]") {
				finished <- nil
				return
			}
		}
		if started {
			finished <- fmt.Errorf("stream interrupted during switch: %v", scanner.Err())
			return
		}
		firstEvent <- fmt.Errorf("missing first event: status %d, error %v", resp.StatusCode, scanner.Err())
	}()
	select {
	case err := <-firstEvent:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		releaseUpstream()
		t.Fatal("short SSE frame was buffered until upstream completion")
	}
	// Change the persisted outbound policy between two frames of a live response.
	_, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		current.Proxy.OutboundDisabled = true
		return true, nil
	})
	releaseUpstream()
	if err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-finished:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("stream did not finish after proxy switch")
	}
}
