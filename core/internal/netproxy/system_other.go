//go:build !windows && !darwin

package netproxy

import "net/url"

func systemProxyForURL(_ *url.URL) *url.URL {
	return nil
}
