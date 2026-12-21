package syslog

import (
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	cfgpkg "github.com/clovapi/switcher/internal/config"
	_ "modernc.org/sqlite"
)

const schemaSQL = `
CREATE TABLE IF NOT EXISTS system_log_meta (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS system_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	at TEXT NOT NULL,
	stream TEXT NOT NULL DEFAULT 'system',
	message TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_system_logs_stream_id ON system_logs(stream,id DESC);
CREATE INDEX IF NOT EXISTS idx_system_logs_at ON system_logs(at DESC, id DESC);
`

func DBPath() (string, error) {
	return cfgpkg.SystemLogsDBPath()
}

func openDB(dbPath string) (*sql.DB, error) { return openDBWithTimeout(dbPath, 5000) }

func openDBWithTimeout(dbPath string, busyMS int) (*sql.DB, error) {
	p := strings.TrimSpace(dbPath)
	if p == "" {
		return nil, errors.New("system log db path is empty")
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return nil, err
	}
	dsn := "file:" + p + "?_pragma=busy_timeout(" + strconv.Itoa(busyMS) + ")&_pragma=journal_mode(WAL)"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, err
	}
	if _, err := db.Exec(schemaSQL); err != nil {
		_ = db.Close()
		return nil, err
	}
	return db, nil
}

func insertEntry(db *sql.DB, entry Entry) error {
	if db == nil {
		return errors.New("system log db is nil")
	}
	result, err := db.Exec(
		`INSERT INTO system_logs (at, stream, message) VALUES (?, ?, ?)`,
		entry.At,
		strings.TrimSpace(entry.Stream),
		entry.Message,
	)
	if err == nil {
		// Prune only forwarding summaries, leaving configuration and diagnostics intact.
		if id, e := result.LastInsertId(); e == nil && id%100 == 0 {
			_, err = db.Exec(`DELETE FROM system_logs WHERE stream='forward' AND id <=
    (SELECT id FROM system_logs WHERE stream='forward' ORDER BY id DESC LIMIT 1 OFFSET 10000)`)
		}
	}
	return err
}

func scanEntry(rows *sql.Rows) (Entry, error) {
	var entry Entry
	var id int64
	if err := rows.Scan(&id, &entry.At, &entry.Stream, &entry.Message); err != nil {
		return Entry{}, err
	}
	entry.ID = strconv.FormatInt(id, 10)
	return entry, nil
}

func listEntries(db *sql.DB, limit int) ([]Entry, error) { return listFiltered(db, limit, "") }

func listFiltered(db *sql.DB, limit int, category string) ([]Entry, error) {
	if db == nil {
		return nil, errors.New("system log db is nil")
	}
	query := `SELECT id, at, stream, message FROM system_logs`
	switch category {
	case "forward":
		query += " WHERE stream='forward'"
	case "config":
		query += " WHERE stream='config'"
	case "system":
		query += " WHERE stream NOT IN ('forward','config')"
	}
	query += " ORDER BY at DESC, id DESC"
	args := []any{}
	if limit > 0 {
		query += ` LIMIT ?`
		args = append(args, limit)
	}
	rows, err := db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var entries []Entry
	for rows.Next() {
		entry, err := scanEntry(rows)
		if err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

func clearDB(db *sql.DB) error {
	if db == nil {
		return errors.New("system log db is nil")
	}
	if _, err := db.Exec(`DELETE FROM system_logs`); err != nil {
		return err
	}
	return nil
}
