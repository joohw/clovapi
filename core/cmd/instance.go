package main

import (
	"debug/buildinfo"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	appbuild "github.com/clovapi/switcher/internal/buildinfo"
	"github.com/clovapi/switcher/internal/selfupdate"
)

var stableVersion = regexp.MustCompile(`^v?[0-9]+\.[0-9]+\.[0-9]+$`)

type managementInfo struct {
	OK      bool
	Version string
	IsDev   bool
}

func (info managementInfo) olderThan(next string) bool {
	return info.OK && !info.IsDev && stableVersion.MatchString(info.Version) &&
		stableVersion.MatchString(next) && selfupdate.IsNewerVersion(info.Version, next)
}

func readManagementInfo(address string) (managementInfo, error) {
	client := &http.Client{
		Timeout:       2 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	req, err := http.NewRequest(http.MethodPost, "http://"+address+"/api/admin/info", strings.NewReader("{}"))
	if err != nil {
		return managementInfo{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Clovapi-Admin", "1")
	resp, err := client.Do(req)
	if err != nil {
		return managementInfo{}, err
	}
	defer resp.Body.Close()
	var info managementInfo
	if resp.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&info) != nil || !info.OK || info.Version == "" {
		return managementInfo{}, fmt.Errorf("unrecognized management server on %s", address)
	}
	return info, nil
}

// Bind first. A nil listener means an equal, newer or development instance owns the UI.
func listenManagement(address string, port int, dev bool) (net.Listener, error) {
	listener, bindErr := net.Listen("tcp", address)
	if bindErr == nil || dev {
		return listener, bindErr
	}
	info, err := readManagementInfo(address)
	if err != nil {
		return nil, fmt.Errorf("%w (%v)", bindErr, err)
	}
	if !info.olderThan(appbuild.Display()) {
		if !info.IsDev && !stableVersion.MatchString(info.Version) {
			return nil, bindErr
		}
		return nil, nil
	}

	pid, err := managementPID(port)
	if err != nil || pid <= 0 || pid == os.Getpid() {
		return nil, fmt.Errorf("cannot identify previous clovapi listener on %s: %v", address, err)
	}
	// Validate the actual executable and re-check ownership and version immediately
	// before signalling. A port number, file name or an HTTP response alone is insufficient.
	verify := func(path string) error {
		bi, err := buildinfo.ReadFile(path)
		if err != nil || bi.Path != "github.com/clovapi/switcher/cmd" {
			return fmt.Errorf("listener %d is not a clovapi executable", pid)
		}
		current, err := readManagementInfo(address)
		owner, lookupErr := managementPID(port)
		if err != nil || current != info || lookupErr != nil || owner != pid {
			return fmt.Errorf("management listener changed during upgrade")
		}
		return nil
	}
	if err := stopPreviousManagement(pid, verify); err != nil {
		return nil, fmt.Errorf("replace clovapi %s: %w", info.Version, err)
	}
	for deadline := time.Now().Add(8 * time.Second); ; {
		listener, err = net.Listen("tcp", address)
		if err == nil || time.Now().After(deadline) {
			return listener, err
		}
		time.Sleep(50 * time.Millisecond)
	}
}
