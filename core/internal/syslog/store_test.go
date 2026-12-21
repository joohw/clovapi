package syslog

import (
	"os"
	"path/filepath"
	"testing"
)

func openTestStore(t *testing.T) *Store {
	t.Helper()
	dir := t.TempDir()
	store := newStoreAt(dir)
	t.Cleanup(func() { _ = store.Close() })
	return store
}

func TestStorePushListAndClear(t *testing.T) {
	store := openTestStore(t)
	store.Push("system", "hello")
	store.Push("stderr", "warn")
	entries := store.ListRecent(10)
	if len(entries) != 2 {
		t.Fatalf("expected 2 entries, got %d", len(entries))
	}
	if entries[0].Message != "warn" || entries[1].Message != "hello" {
		t.Fatalf("unexpected order/messages: %+v", entries)
	}
	store.Clear()
	if len(store.ListRecent(10)) != 0 {
		t.Fatalf("expected cleared store")
	}
}

func TestStorePersistsAcrossReopen(t *testing.T) {
	dir := t.TempDir()
	store := newStoreAt(dir)
	store.Push("system", "persist me")
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}

	reopened := newStoreAt(dir)
	t.Cleanup(func() { _ = reopened.Close() })
	entries := reopened.ListRecent(10)
	if len(entries) != 1 || entries[0].Message != "persist me" {
		t.Fatalf("unexpected reopened entries: %+v", entries)
	}
	dbPath := filepath.Join(dir, "system-logs.sqlite")
	if _, err := os.Stat(dbPath); err != nil {
		t.Fatalf("expected sqlite file at %s: %v", dbPath, err)
	}
}

func TestForwardRetentionPreservesOtherCategories(t *testing.T) {
	s := openTestStore(t)
	s.Push("config", "keep")
	_, err := s.db.Exec(`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<10098)
 INSERT INTO system_logs(at,stream,message) SELECT '2026-01-01','forward','test' FROM n`)
	if err != nil {
		t.Fatal(err)
	}
	s.Push("forward", "latest")
	for category, count := range map[string]int{"config": 1, "forward": 10000, "system": 0} {
		rows, err := listFiltered(s.db, 0, category)
		if err != nil || len(rows) != count {
			t.Fatal(category, len(rows), err)
		}
	}
}
