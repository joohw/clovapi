package discovery

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// RemoveLocalEntry edits only the fields owned by the discovered source.
func (s Source) RemoveLocalEntry() error {
	if len(s.EnvNames) > 0 {
		if !s.UserEnv || len(s.envValues) == 0 {
			return fmt.Errorf("no matching user environment variables for %s", s.Name)
		}
		return removeUserEnvironment(s.envValues)
	}
	info, err := os.Lstat(s.SourcePath)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("expected a regular configuration file: %s", s.SourcePath)
	}
	data, err := os.ReadFile(s.SourcePath)
	if err != nil {
		return err
	}
	var doc map[string]json.RawMessage
	if err = json.Unmarshal(data, &doc); err != nil {
		return err
	}
	var section string
	var keys []string
	switch s.SourceTool {
	case "Claude Code":
		keys = []string{"claudeAiOauth"}
	case "Codex CLI":
		keys = []string{"tokens"}
	case "Codex CLI auth.json":
		keys = []string{"OPENAI_API_KEY"}
	case "Claude Code settings.json":
		section = "env"
		keys = []string{"ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_MODEL"}
	case "OpenCode":
		section = "provider"
		keys = []string{s.entryKey}
	case "OpenCode auth.json":
		keys = []string{s.entryKey}
	default:
		return fmt.Errorf("unsupported local source: %s", s.SourceTool)
	}
	entries := doc
	if section != "" {
		entries = nil
		if err = json.Unmarshal(doc[section], &entries); err != nil {
			return err
		}
	}
	for _, key := range keys {
		delete(entries, key)
	}
	if section != "" {
		if len(entries) == 0 {
			delete(doc, section)
		} else {
			doc[section], err = json.Marshal(entries)
			if err != nil {
				return err
			}
		}
	}
	if len(doc) == 0 {
		return os.Remove(s.SourcePath)
	}
	data, err = json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.SourcePath), ".clovapi-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(append(data, '\n')); err == nil {
		err = tmp.Chmod(info.Mode().Perm())
	}
	closeErr := tmp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(tmp.Name(), s.SourcePath)
}
