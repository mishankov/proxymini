package config_test

import (
	"testing"

	"github.com/BurntSushi/toml"
	"github.com/mishankov/proxymini/internal/config"
)

func TestInvalidHeaders(t *testing.T) {
	for _, input := range []string{
		`headers = "invalid"`,
		`headers = { X-Tag = [] }`,
		`headers = { X-Tag = ["one", 2] }`,
		`headers = { X-Tag = "one", x-tag = "two" }`,
	} {
		var route config.Proxy
		if _, err := toml.Decode(input, &route); err == nil {
			t.Errorf("expected config error for %s", input)
		}
	}
}
