package proxy

import (
	"net/http"

	"github.com/clovapi/switcher/internal/netproxy"
)

func defaultUpstreamHTTPClient() *http.Client {
	return netproxy.ClientFor("", 0)
}
