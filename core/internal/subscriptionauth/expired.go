package subscriptionauth

import (
	"encoding/json"
	"errors"
	"net/http"
)

var ErrExpiredKey = errors.New("供应商凭证已过期，请更新 API Key 后重试")
var ErrExpiredSubscription = errors.New("订阅凭证已过期，请重新登录该订阅账号后重试")

func IsTokenExpired(status int, body []byte) bool {
	if status != http.StatusUnauthorized {
		return false
	}
	var reply struct {
		Code   string
		Error  struct{ Code string }
		Detail struct{ Code string }
	}
	return json.Unmarshal(body, &reply) == nil && (reply.Code == "token_expired" || reply.Error.Code == "token_expired" || reply.Detail.Code == "token_expired")
}
