package graph

import (
	"context"
	"errors"
	"github.com/gehan-malshan/matchmate/graphql-gateway/graph/model"
	"github.com/gehan-malshan/matchmate/graphql-gateway/internal/upstream"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDisabledRegistrationDoesNotCallAccount(t *testing.T) {
	resolver := &Resolver{RegistrationDisabled: true}
	result, err := resolver.Mutation().Register(context.Background(), model.RegisterInput{})
	var problem *upstream.Problem
	if result != nil || !errors.As(err, &problem) || problem.Code != "REGISTRATION_UNAVAILABLE" || problem.Status != http.StatusServiceUnavailable {
		t.Fatalf("expected explicit closure, got %v", err)
	}
}
func TestDisabledOnlinePaymentsCannotCreateAnOnlineHold(t *testing.T) {
	calls := 0
	owner := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{}"))
	}))
	defer owner.Close()
	resolver := &Resolver{OnlinePaymentsDisabled: true, Upstream: upstream.New(upstream.Services{Booking: owner.URL})}
	online := "ONLINE"
	for _, method := range []*string{nil, &online} {
		if _, err := resolver.Mutation().CreateBooking(context.Background(), "event", method, "test"); err == nil {
			t.Fatal("online booking should be unavailable")
		}
	}
	if _, err := resolver.Mutation().InitiatePayment(context.Background(), model.CheckoutCustomerInput{}, "test"); err == nil {
		t.Fatal("checkout should be unavailable")
	}
	if calls != 0 {
		t.Fatal("disabled operations contacted an owner service")
	}
	venue := "AT_VENUE"
	if _, err := resolver.Mutation().CreateBooking(context.Background(), "event", &venue, "venue-test"); err != nil || calls != 1 {
		t.Fatalf("venue booking must still reach its owner, calls=%d error=%v", calls, err)
	}
}
