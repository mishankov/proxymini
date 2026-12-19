package proxy

import (
	"bytes"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"syscall"
	"time"

	"github.com/mishankov/proxymini/internal/config"
	"github.com/mishankov/proxymini/internal/requestlog"
	"github.com/mishankov/proxymini/internal/utils"
	"github.com/platforma-dev/platforma/log"
)

type ProxyHandler struct {
	rlSvc          *requestlog.RequestLogService
	config         *config.Config
	insecureClient *http.Client
}

func NewProxyHandler(rlSvc *requestlog.RequestLogService, config *config.Config) *ProxyHandler {
	insecureClient := &http.Client{
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		},
	}

	return &ProxyHandler{
		rlSvc:          rlSvc,
		config:         config,
		insecureClient: insecureClient,
	}
}

func (ph *ProxyHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Proxy-Mini", "true")
	startedAt := time.Now()

	proxies, err := ph.config.LoadProxies()
	if err != nil {
		handleError(w, fmt.Errorf("error getting config: %w", err), http.StatusInternalServerError)
		return
	}

	var route config.Proxy
	for _, proxy := range proxies {
		if strings.HasPrefix(r.URL.Path, proxy.Prefix) {
			route = proxy
		}
	}

	if route.Target == "" {
		handleError(w, fmt.Errorf("no matching proxy found for URL: %s", fullURL(r)), http.StatusNotFound)
		return
	}

	reqBody, err := io.ReadAll(r.Body)
	if err != nil {
		handleError(w, fmt.Errorf("error reading request body: %w", err), http.StatusInternalServerError)
		return
	}

	targetUrl := route.Target + strings.TrimPrefix(r.URL.Path, route.Prefix)
	if r.URL.RawQuery != "" {
		targetUrl += "?" + r.URL.RawQuery
	}
	if r.URL.Fragment != "" {
		targetUrl += "#" + r.URL.Fragment
	}

	req, err := http.NewRequest(r.Method, targetUrl, bytes.NewReader(reqBody))
	if err != nil {
		handleError(w, fmt.Errorf("error creating request: %w", err), http.StatusInternalServerError)
		return
	}

	req.Header = r.Header.Clone()
	client := http.DefaultClient
	if route.InsecureTLSSkipVerify {
		client = ph.insecureClient
	}
	if len(route.Headers) > 0 {
		// A partial prefix match can append path text to the target host.
		target, err := url.Parse(route.Target)
		if err != nil || req.URL.Host != target.Host {
			handleError(w, errors.New("invalid proxy target host"), http.StatusBadRequest)
			return
		}
		if err := setHeaders(req.Header, route.Headers); err != nil {
			handleError(w, err, http.StatusInternalServerError)
			return
		}
		client = &http.Client{Transport: client.Transport, CheckRedirect: sameOriginRedirect}
	}

	resp, err := client.Do(req)
	if err != nil {
		handleError(w, fmt.Errorf("error making request: %w", err), http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()

	for hn, hvs := range resp.Header {
		for _, hv := range hvs {
			w.Header().Add(hn, hv)
		}
	}

	w.WriteHeader(resp.StatusCode)

	body, err := utils.CopyBuffer(w, resp.Body, []byte{})
	// Some clients cause `write: broken pipe` error in the end of a request. This seems to be ok, so ignore `syscall.EPIPE`.
	if err != nil && !errors.Is(err, syscall.EPIPE) {
		handleError(w, fmt.Errorf("error copying buffer: %w", err), http.StatusInternalServerError)
	}

	elapsedMS := time.Since(startedAt).Milliseconds()

	if !route.SkipLogging {
		reqLog := requestlog.New(
			r.Method,
			fullURL(r),
			targetUrl,
			r.Header,
			string(reqBody),
			resp.StatusCode,
			resp.Header,
			string(body),
			elapsedMS,
		)

		err = ph.rlSvc.Save(reqLog)
		if err != nil {
			log.ErrorContext(r.Context(), "failed to save request log", "error", err)
		}
	}
}

var envReference = regexp.MustCompile(`\$\{[a-zA-Z_][a-zA-Z0-9_]*\}`)

func setHeaders(headers http.Header, configured config.Headers) error {
	for name, templates := range configured {
		var missing bool
		expand := func(ref string) string {
			v := os.Getenv(ref[2 : len(ref)-1])
			if v == "" {
				missing = true
			}
			return v
		}
		values := make([]string, len(templates))
		for i, template := range templates {
			values[i] = envReference.ReplaceAllStringFunc(template, expand)
			if missing {
				return fmt.Errorf("missing environment variable for header %q", name)
			}
		}
		headers[name] = values
	}
	return nil
}

func sameOriginRedirect(req *http.Request, via []*http.Request) error {
	target := via[0].URL
	if req.URL.Scheme != target.Scheme || req.URL.Host != target.Host {
		return http.ErrUseLastResponse
	}
	if len(via) >= 10 {
		return errors.New("stopped after 10 redirects")
	}
	return nil
}

func handleError(w http.ResponseWriter, err error, status int) {
	log.ErrorContext(context.Background(), "request handling error", "status", status, "error", err)
	w.WriteHeader(status)
	w.Write([]byte(err.Error()))
}

// fullURL returns the full URL of the incoming request, including protocol, host, path, query parameters, and fragment.
func fullURL(r *http.Request) string {
	builder := strings.Builder{}

	if r.TLS != nil {
		builder.WriteString("https://")
	} else {
		builder.WriteString("http://")
	}

	builder.WriteString(r.Host)
	builder.WriteString(r.URL.Path)

	if r.URL.RawQuery != "" {
		builder.WriteString("?" + r.URL.RawQuery)
	}

	if r.URL.Fragment != "" {
		builder.WriteString("#" + r.URL.Fragment)
	}

	return builder.String()
}
