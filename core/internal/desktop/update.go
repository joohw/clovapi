package desktop

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/clovapi/switcher/internal/buildinfo"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/selfupdate"
	"github.com/clovapi/switcher/internal/service"
)

type UpdateStatusResult struct {
	OK              bool   `json:"ok"`
	CurrentVersion  string `json:"currentVersion"`
	LatestVersion   string `json:"latestVersion,omitempty"`
	UpdateAvailable bool   `json:"updateAvailable"`
	Checking        bool   `json:"checking"`
	Updating        bool   `json:"updating"`
	LastCheckedAt   string `json:"lastCheckedAt,omitempty"`
	Error           string `json:"error,omitempty"`
}

type UpdateApplyResult struct {
	OK             bool   `json:"ok"`
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion,omitempty"`
	Updated        bool   `json:"updated"`
	Updating       bool   `json:"updating"`
	UpToDate       bool   `json:"upToDate"`
	TargetPath     string `json:"targetPath,omitempty"`
	Error          string `json:"error,omitempty"`
}

var updateState struct {
	mu              sync.Mutex
	latestVersion   string
	updateAvailable bool
	checking        bool
	updating        bool
	lastCheckedAt   time.Time
	lastError       string
}

func snapshotUpdateStatus() UpdateStatusResult {
	updateState.mu.Lock()
	defer updateState.mu.Unlock()
	last := ""
	if !updateState.lastCheckedAt.IsZero() {
		last = updateState.lastCheckedAt.Format(time.RFC3339)
	}
	return UpdateStatusResult{
		OK:              true,
		CurrentVersion:  buildinfo.Display(),
		LatestVersion:   updateState.latestVersion,
		UpdateAvailable: updateState.updateAvailable,
		Checking:        updateState.checking,
		Updating:        updateState.updating,
		LastCheckedAt:   last,
		Error:           updateState.lastError,
	}
}

// CheckForUpdate queries the release server for a newer clovapi version.
func CheckForUpdate(ctx context.Context) UpdateStatusResult {
	updateState.mu.Lock()
	if updateState.checking {
		updateState.mu.Unlock()
		return snapshotUpdateStatus()
	}
	updateState.checking = true
	updateState.lastError = ""
	updateState.mu.Unlock()

	checkCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	execPath, _ := os.Executable()
	res, err := selfupdate.Update(checkCtx, execPath, selfupdate.Options{CheckOnly: true})

	updateState.mu.Lock()
	updateState.checking = false
	updateState.lastCheckedAt = time.Now()
	if err != nil {
		updateState.lastError = err.Error()
		updateState.mu.Unlock()
		st := snapshotUpdateStatus()
		st.OK = false
		return st
	}
	updateState.latestVersion = res.LatestVersion
	updateState.updateAvailable = !res.UpToDate && selfupdate.IsNewerVersion(buildinfo.VersionString(), res.LatestVersion)
	updateState.lastError = ""
	updateState.mu.Unlock()
	return snapshotUpdateStatus()
}

// GetUpdateStatus returns the cached update status, or triggers/performs a check.
func GetUpdateStatus(force bool) UpdateStatusResult {
	if force {
		return CheckForUpdate(context.Background())
	}
	st := snapshotUpdateStatus()
	if st.LastCheckedAt == "" && !st.Checking {
		go func() {
			_ = CheckForUpdate(context.Background())
		}()
	}
	return st
}

// StartBackgroundUpdateChecker checks for updates shortly after startup and periodically every 6 hours.
func StartBackgroundUpdateChecker(ctx context.Context) {
	go func() {
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		}
		_ = CheckForUpdate(ctx)
		ticker := time.NewTicker(6 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				_ = CheckForUpdate(ctx)
			}
		}
	}()
}

// ApplyUpdate downloads and installs the latest release and triggers service restart.
func ApplyUpdate() UpdateApplyResult {
	updateState.mu.Lock()
	if updateState.updating {
		updateState.mu.Unlock()
		return UpdateApplyResult{
			OK:             false,
			CurrentVersion: buildinfo.Display(),
			Updating:       true,
			Error:          "An update is already in progress",
		}
	}
	updateState.updating = true
	updateState.lastError = ""
	updateState.mu.Unlock()

	execPath, err := os.Executable()
	if err != nil {
		updateState.mu.Lock()
		updateState.updating = false
		updateState.lastError = err.Error()
		updateState.mu.Unlock()
		return UpdateApplyResult{OK: false, CurrentVersion: buildinfo.Display(), Error: err.Error()}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()

	res, err := selfupdate.Update(ctx, execPath, selfupdate.Options{
		InPlace: runtime.GOOS != "windows",
	})
	if err != nil {
		updateState.mu.Lock()
		updateState.updating = false
		updateState.lastError = err.Error()
		updateState.mu.Unlock()
		return UpdateApplyResult{
			OK:             false,
			CurrentVersion: buildinfo.Display(),
			LatestVersion:  res.LatestVersion,
			Error:          err.Error(),
		}
	}

	if res.UpToDate {
		updateState.mu.Lock()
		updateState.updating = false
		updateState.updateAvailable = false
		updateState.latestVersion = res.LatestVersion
		updateState.mu.Unlock()
		return UpdateApplyResult{
			OK:             true,
			CurrentVersion: buildinfo.Display(),
			LatestVersion:  res.LatestVersion,
			UpToDate:       true,
			TargetPath:     res.TargetPath,
		}
	}

	// Schedule graceful exit / service restart so the response flushes to the UI first.
	cliBin, _ := config.CliBinPath()
	sameExec := filepath.Clean(execPath) == filepath.Clean(res.TargetPath) ||
		(cliBin != "" && filepath.Clean(cliBin) == filepath.Clean(execPath))
	go func() {
		time.Sleep(450 * time.Millisecond)
		if runtime.GOOS == "windows" {
			if sameExec {
				os.Exit(0)
			}
			if st, stErr := service.QueryStatus(service.DefaultManagePort); stErr == nil && st.Installed {
				_, _ = service.Install(service.InstallOptions{BinaryPath: res.TargetPath, ManagePort: service.DefaultManagePort})
			}
			return
		}
		if st, stErr := service.QueryStatus(service.DefaultManagePort); stErr == nil && st.Installed {
			_, _ = service.Restart(service.DefaultManagePort)
			return
		}
		if sameExec && !strings.HasPrefix(buildinfo.Display(), "dev") {
			os.Exit(0)
		}
	}()

	return UpdateApplyResult{
		OK:             true,
		CurrentVersion: buildinfo.Display(),
		LatestVersion:  res.LatestVersion,
		Updated:        res.Updated,
		Updating:       true,
		TargetPath:     res.TargetPath,
	}
}
