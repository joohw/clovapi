package agents

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"strings"
	"time"
)

var (
	ErrGoogleOneLogin = errors.New("Google One requires a personal Google login in agy")
	ErrGoogleOneQuota = errors.New("Gemini subscription quota exhausted")
	errAgyTask        = errors.New("Antigravity CLI did not complete the task")
)

// This policy applies only to the new session. A client cannot grant access to
// the machine, local projects, or configured MCP servers through the gateway.
const taskSettings = `{"permissions":{"deny":["read_file(*)","write_file(*)","command(*)","unsandboxed(*)","mcp(*)","read_url(*)","execute_url(*)"]}}`

type GoogleOneResult struct {
	Status   string
	Response string
	Error    string
	Usage    struct {
		Input    int `json:"input_tokens"`
		Output   int `json:"output_tokens"`
		Thinking int `json:"thinking_tokens"`
		Cached   int `json:"cache_read_tokens"`
	}
}

// RunGoogleOneTask delegates one complete text task to the official agent.
// Never share a conversation, working directory or stdin between clients.
func RunGoogleOneTask(ctx context.Context, model, task string, delta func(string) error) (GoogleOneResult, error) {
	if !geminiModelID.MatchString(model) || strings.TrimSpace(task) == "" {
		return GoogleOneResult{}, errors.New("invalid Gemini task")
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	path := agyPath(defaultOptions(Options{}))
	dir, err := os.MkdirTemp("", "clovapi-agy-")
	if err != nil {
		return GoogleOneResult{}, errAgyTask
	}
	defer os.RemoveAll(dir)
	// Re-check even for cached models. The user may have signed out or
	// switched agy to another authentication method since the last refresh.
	status, err := checkGoogleOne(ctx, path, dir, false)
	if err != nil || status.State != "signed-in" {
		return GoogleOneResult{}, ErrGoogleOneLogin
	}
	var input bytes.Buffer
	if err := json.NewEncoder(&input).Encode(map[string]any{"event": "user", "message": map[string]string{"content": task}}); err != nil {
		return GoogleOneResult{}, errAgyTask
	}
	cmd := exec.CommandContext(ctx, path, "--input-format", "stream-json", "--output-format", "stream-json",
		"--disable-slash-commands", "--no-server", "--mode", "plan", "--model", model, "--settings", taskSettings)
	cmd.Dir, cmd.Stdin = dir, &input
	hideCommandWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil || cmd.Start() != nil {
		return GoogleOneResult{}, errAgyTask
	}
	stop := context.AfterFunc(ctx, func() { _ = stdout.Close() })
	result, readErr := readAgyTask(stdout, delta)
	stop()
	if ctx.Err() != nil {
		readErr = ctx.Err()
	}
	if readErr != nil {
		cancel()
	}
	waitErr := cmd.Wait()
	if readErr != nil {
		return GoogleOneResult{}, readErr
	}
	if waitErr != nil {
		return GoogleOneResult{}, errAgyTask
	}
	return result, nil
}

// Only the agent's public response is forwarded. Tool traces, local paths,
// login information and raw CLI errors must stay out of client responses.
func readAgyTask(r io.Reader, delta func(string) error) (GoogleOneResult, error) {
	dec := json.NewDecoder(io.LimitReader(r, 32<<20))
	var result *GoogleOneResult
	for {
		var entry struct {
			Event string
			Step  struct {
				Type string `json:"step_type"`
				Text string `json:"text_delta"`
			} `json:"step_update"`
			Result *GoogleOneResult
		}
		err := dec.Decode(&entry)
		if err == io.EOF {
			break
		}
		if err != nil || result != nil {
			return GoogleOneResult{}, errAgyTask
		}
		switch entry.Event {
		case "step_update":
			if delta != nil && entry.Step.Type == "agent_response" && entry.Step.Text != "" {
				if err := delta(entry.Step.Text); err != nil {
					return GoogleOneResult{}, err
				}
			}
		case "result":
			result = entry.Result
			if result == nil || result.Status != "SUCCESS" || result.Response == "" {
				if result != nil {
					msg := strings.ToLower(result.Error)
					if strings.Contains(msg, "quota") || strings.Contains(msg, "resource_exhausted") || strings.Contains(msg, "rate limit") {
						return GoogleOneResult{}, ErrGoogleOneQuota
					}
				}
				return GoogleOneResult{}, errAgyTask
			}
		}
	}
	if result == nil {
		return GoogleOneResult{}, errAgyTask
	}
	return *result, nil
}
