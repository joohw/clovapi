package proxy

import (
	"net/http/httptest"
	"testing"
	"time"
)

func TestActivityBranches(t *testing.T) {
	var s Server
	d, p, changed := s.activity.snapshot()
	if d+p != 0 {
		t.Fatal("not idle")
	}
	direct := s.activity.begin(false)
	select {
	case <-changed:
	case <-time.After(time.Second):
		t.Fatal("no notification")
	}
	proxy1 := s.activity.begin(true)
	proxy2 := s.activity.begin(true)
	check := func(wantD, wantP int) {
		t.Helper()
		d, p, _ := s.activity.snapshot()
		if d != wantD || p != wantP {
			t.Fatalf("got direct=%d proxied=%d", d, p)
		}
	}
	check(1, 2)
	proxy1()
	proxy1()
	check(1, 1)
	direct()
	check(0, 1)
	proxy2()
	check(0, 0)
	req := httptest.NewRequest("GET", "/__debug/activity", nil)
	w := httptest.NewRecorder()
	s.handleActivity(w, req)
	if w.Code != 404 {
		t.Fatal("non-local access")
	}
}
