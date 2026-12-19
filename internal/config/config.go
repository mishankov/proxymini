package config

import (
	"fmt"
	"net/http"
	"os"
	"strings"

	"github.com/BurntSushi/toml"
)

func getStringOrDefault(name, def string) string {
	value := os.Getenv(name)

	if len(value) == 0 {
		return def
	}

	return strings.TrimSpace(value)
}

type Config struct {
	Port       string
	ConfigPath string
	DBPath     string
	AuthToken  string
	Retention  int
	Proxies    []Proxy `toml:"proxy"`
}

type Proxy struct {
	Headers               Headers `toml:"headers"`
	Prefix                string  `toml:"prefix"`
	Target                string  `toml:"target"`
	SkipLogging           bool    `toml:"skipLogging"`
	InsecureTLSSkipVerify bool    `toml:"insecureTLSSkipVerify"`
}

type Headers map[string][]string

// UnmarshalTOML accepts a single string or an ordered list of strings per header.
func (h *Headers) UnmarshalTOML(data any) error {
	table, ok := data.(map[string]any)
	if !ok {
		return fmt.Errorf("headers must be a table")
	}
	headers := make(Headers, len(table))
	for key, raw := range table {
		name := http.CanonicalHeaderKey(key)
		if _, exists := headers[name]; exists {
			return fmt.Errorf("duplicate header %q", name)
		}
		if value, ok := raw.(string); ok {
			headers[name] = []string{value}
			continue
		}
		values, ok := raw.([]any)
		if !ok || len(values) == 0 {
			return fmt.Errorf("header %q must be a string or a non-empty array of strings", name)
		}
		for _, item := range values {
			value, ok := item.(string)
			if !ok {
				return fmt.Errorf("header %q must contain only strings", name)
			}
			headers[name] = append(headers[name], value)
		}
	}
	*h = headers
	return nil
}

func New() (*Config, error) {
	var config Config

	config.Port = getStringOrDefault("PROXYMINI_PORT", "14443")
	config.ConfigPath = getStringOrDefault("PROXYMINI_CONFIG", "proxymini.conf.toml")
	config.DBPath = getStringOrDefault("PROXYMINI_DB", "rl.db")
	config.AuthToken = getStringOrDefault("PROXYMINI_AUTH_TOKEN", "")

	data, err := os.ReadFile(config.ConfigPath)
	if err != nil {
		return nil, err
	}

	_, err = toml.Decode(string(data), &config)
	if err != nil {
		return nil, err
	}

	return &config, nil
}

func (c *Config) LoadProxies() ([]Proxy, error) {
	var fresh Config
	if _, err := toml.DecodeFile(c.ConfigPath, &fresh); err != nil {
		return nil, err
	}
	return fresh.Proxies, nil
}
