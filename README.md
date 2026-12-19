# ProxyMini

ProxyMini is a lightweight proxy server written in Go that provides HTTP request logging capabilities

## Configuration

### Environment variables

- `PROXYMINI_PORT`: The port on which the ProxyMini server will listen. Default is 14443.
- `PROXYMINI_CONFIG`: The path to the TOML configuration file. Default is "proxymini.conf.toml".
- `PROXYMINI_DB`: The path to the database file used for request logging. Default is "rl.db".

### Configuration file

ProxyMini uses a TOML file to define proxy routing rules. Example config:
```toml
[[proxy]]
prefix = "/api"
target = "http://api-server:8080"

[[proxy]]
prefix = "/auth"
target = "http://auth-service:9000"
```

More specific rules should be before more general ones.

#### Proxy Configuration Options

Each proxy entry supports the following options:

- `prefix` (required): The URL path prefix to match
- `target` (required): The target URL to proxy requests to
- `headers` (optional) sets request headers for this route's upstream
- `skipLogging` (optional): Set to `true` to disable request logging for this proxy route
- `insecureTLSSkipVerify` (optional): Set to `true` to skip TLS certificate verification when proxying to HTTPS targets with self-signed or invalid certificates

Example with logging and TLS options:
```toml
[[proxy]]
prefix = "/api"
target = "https://api-server:8443"
skipLogging = false
insecureTLSSkipVerify = true
```

#### Upstream request headers

Use `[proxy.headers]` under a route to set literal values or insert environment variables with `${NAME}`.

```toml
[[proxy]]
prefix = "/api"
target = "https://api.example.com"

[proxy.headers]
Authorization = "Bearer ${API_TOKEN}"
X-Source = "proxymini"
```

You can also write the same headers as an inline TOML table.

```toml
[[proxy]]
prefix = "/api"
target = "https://api.example.com"
headers = { Authorization = "Bearer ${API_TOKEN}", X-Source = "proxymini" }
```

Set `API_TOKEN` in ProxyMini's environment. If a referenced variable is unset or empty, requests to that route return HTTP 500 without contacting the upstream.

Configured values replace matching client headers. ProxyMini logs the original request headers and forwards unrelated headers unchanged. The HTTP transport manages fields such as `Host` and `Content-Length` itself.

For routes with configured headers, ProxyMini only follows redirects when the scheme and host (including any explicit port) match the target exactly. It returns other redirects to the client to avoid sending credentials elsewhere.

#### Logs Retention

ProxyMini can automatically clean up old request logs to prevent database bloat. Configure retention using the `retention` parameter in your TOML config file:

```toml
# Global retention setting (seconds)
retention = 604800  # 7 days

[[proxy]]
prefix = "/api"
target = "http://api-server:8080"
```

- `retention` (optional): Time in seconds to keep request logs before automatic deletion. When set to a value greater than 0, ProxyMini runs a cleanup job every hour to delete logs older than the retention period. Default is `0` (retention disabled - logs are kept indefinitely).

## Runtime commands

ProxyMini now runs on Platforma's `application` + `httpserver` packages.

```shell
# start proxy server
go run ./cmd/proxymini run

# show available commands
go run ./cmd/proxymini --help
```

### SQLite migrations

ProxyMini still uses SQLite for request logs.

- SQLite schema migration runs automatically during `run` as a startup task.
- `migrate` command is intentionally a no-op for SQLite, because Platforma's native database migration command targets PostgreSQL repositories.

## Web UI

ProxyMini includes a web interface for viewing request logs. Access it by navigating to `/app`

![ProxyMini request log and inspector with sample requests](docs/images/web.png)

| Shortcut | Action |
| --- | --- |
| `/` | Focus search |
| `Enter` / `Esc` in search | Focus the selected result / leave search without clearing it |
| `J` / `K` | Select the next / previous request |
| `[` / `]` | Switch inspector tabs |
| `P` | Pause or resume live updates |
| `I` | Show pending requests while paused |
| `R` | Refresh logs |
| `Shift+C` | Copy the selected log as JSON |
| `Shift+D` | Open the delete dialog. Type `DELETE` and press `Enter` to confirm, or press `Esc` to cancel. |

### Frontend Development (SvelteKit + Bun)

The UI source lives in `webui/` and is built as a static site into `webui/build/`.
The `webui/build/` contents are generated and are not committed to git.

Prerequisites:
- [Bun](https://bun.sh/)
- [Task](https://taskfile.dev/) (recommended command runner)

Common commands:
```shell
# install frontend dependencies
task ui:install

# build static UI into webui/build
task ui:build

# run sveltekit dev server
task ui:dev

# build UI + backend binary
task build

# run UI checks + backend tests
task test
```

Run the browser tests against the static build with a mock log API.

```shell
cd webui
bun install --frozen-lockfile
bunx playwright install chromium
bun run test:e2e
```

## Deployment

Download binary from [release page](https://github.com/mishankov/proxymini/releases) or use [docker image](https://github.com/mishankov/proxymini/pkgs/container/proxymini):

```shell
docker pull ghcr.io/mishankov/proxymini:latest
```

### Docker compose example

```yml
services:
  proxy:
    image: ghcr.io/mishankov/proxymini:latest
    ports:
      - "14443:14443"
    volumes:
      # mapping config file to container
      - ./proxymini.conf.toml:/app/proxymini.conf.toml:ro
      # mapping folder with database
      - ./data:/app/data:rw
```
