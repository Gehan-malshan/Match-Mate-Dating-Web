package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/99designs/gqlgen/graphql"
	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/extension"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	"github.com/99designs/gqlgen/graphql/playground"
	"github.com/gehan-malshan/matchmate/graphql-gateway/graph"
	"github.com/gehan-malshan/matchmate/graphql-gateway/internal/config"
	requestcontext "github.com/gehan-malshan/matchmate/graphql-gateway/internal/transport"
	"github.com/gehan-malshan/matchmate/graphql-gateway/internal/upstream"
	"github.com/vektah/gqlparser/v2/gqlerror"
)

func main() {
	cfg := config.Load()
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	client := upstream.New(cfg.Services)
	server := handler.New(graph.NewExecutableSchema(graph.Config{Resolvers: &graph.Resolver{Upstream: client, RegistrationDisabled: cfg.RegistrationDisabled, EmailDeliveryDisabled: cfg.EmailDeliveryDisabled, OnlinePaymentsDisabled: cfg.OnlinePaymentsDisabled}}))
	server.AddTransport(transport.Options{})
	server.AddTransport(transport.GET{})
	server.AddTransport(transport.POST{})
	server.Use(extension.Introspection{})
	server.Use(extension.FixedComplexityLimit(250))
	server.SetErrorPresenter(func(ctx context.Context, err error) *gqlerror.Error {
		presented := graphql.DefaultErrorPresenter(ctx, err)
		var problem *upstream.Problem
		if errors.As(err, &problem) {
			presented.Message = problem.Error()
			presented.Extensions = map[string]any{"code": problem.Code, "httpStatus": problem.Status}
		}
		return presented
	})

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health/live", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.Handle("GET /auth/google/start", accountOAuthProxy(client, "/auth/google/start"))
	mux.Handle("GET /auth/google/callback", accountOAuthProxy(client, "/auth/google/callback"))
	mux.Handle("GET /media/events/{eventId}", eventImageProxy(client))
	mux.Handle("/graphql", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if err := validateGraphQLRequest(r, cfg.MaxQueryBytes, cfg.MaxQueryDepth); err != nil {
			writeGraphQLRequestError(w, err)
			return
		}
		server.ServeHTTP(w, r.WithContext(requestcontext.WithHTTP(r.Context(), r, w)))
	}))
	if os.Getenv("APP_ENV") != "production" {
		mux.Handle("/", playground.Handler("MatchMate GraphQL", "/graphql"))
	}
	httpServer := &http.Server{Addr: cfg.Address, Handler: cors(cfg, mux), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	logger.Info("graphql_gateway_started", "address", cfg.Address)
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		logger.Error("graphql_gateway_stopped", "error", err)
		os.Exit(1)
	}
}

var eventIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func eventImageProxy(client *upstream.Client) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("eventId")
		if !eventIDPattern.MatchString(id) {
			http.NotFound(w, r)
			return
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, client.Services.Event+"/events/"+id+"/image", nil)
		if err != nil {
			http.Error(w, "Image unavailable", http.StatusBadGateway)
			return
		}
		response, err := client.HTTP.Do(req)
		if err != nil {
			http.Error(w, "Image unavailable", http.StatusBadGateway)
			return
		}
		defer response.Body.Close()
		if response.StatusCode != http.StatusOK {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = io.Copy(w, io.LimitReader(response.Body, 1<<20))
	})
}

// accountOAuthProxy exposes only the browser OAuth redirect endpoints. The
// Account service stays private behind the GraphQL gateway in production.
func accountOAuthProxy(client *upstream.Client, path string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		target := client.Services.Account + path
		if r.URL.RawQuery != "" {
			target += "?" + r.URL.RawQuery
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
		if err != nil {
			http.Error(w, "OAuth service unavailable", http.StatusBadGateway)
			return
		}
		response, err := client.HTTP.Do(req)
		if err != nil {
			http.Error(w, "OAuth service unavailable", http.StatusBadGateway)
			return
		}
		defer response.Body.Close()
		for key, values := range response.Header {
			for _, value := range values {
				if key == "Set-Cookie" {
					value = strings.Replace(value, "Path=/api/v1/auth", "Path=/", 1)
				}
				w.Header().Add(key, value)
			}
		}
		w.WriteHeader(response.StatusCode)
		_, _ = io.Copy(w, response.Body)
	})
}

func cors(cfg config.Config, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if cfg.AllowedOrigins[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Correlation-ID")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
