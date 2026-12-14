package parsers

import (
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gocolly/colly/v2"
)

type retryRoundTripper struct {
	attempts atomic.Int32
}

func (rt *retryRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if rt.attempts.Add(1) == 1 {
		return &http.Response{
			StatusCode: http.StatusTooManyRequests,
			Status:     "429 Too Many Requests",
			Body:       io.NopCloser(strings.NewReader("")),
			Header:     make(http.Header),
			Request:    req,
		}, nil
	}
	return &http.Response{
		StatusCode: http.StatusOK,
		Status:     "200 OK",
		Body:       io.NopCloser(strings.NewReader("<html><body>ok</body></html>")),
		Header:     http.Header{"Content-Type": []string{"text/html"}},
		Request:    req,
	}, nil
}

func TestCleanLinkedInURL(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "strips tracking query params",
			in:   "https://in.linkedin.com/jobs/view/backend-developer-at-acme-4464528646?position=1&pageNum=0&refId=abc",
			want: "https://in.linkedin.com/jobs/view/backend-developer-at-acme-4464528646",
		},
		{
			name: "keeps clean URL unchanged",
			in:   "https://www.linkedin.com/jobs/view/software-engineer-123456",
			want: "https://www.linkedin.com/jobs/view/software-engineer-123456",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := cleanLinkedInURL(tc.in); got != tc.want {
				t.Fatalf("cleanLinkedInURL(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestVisitWithRetryOn429(t *testing.T) {
	rt := &retryRoundTripper{}
	c := colly.NewCollector(colly.AllowURLRevisit())
	c.WithTransport(rt)

	if err := visitWithRetry(c, "https://www.linkedin.com/jobs/search?keywords=test", 2, 10*time.Millisecond); err != nil {
		t.Fatalf("expected retry to succeed, got error: %v", err)
	}
	if got := rt.attempts.Load(); got != 2 {
		t.Fatalf("expected 2 attempts, got %d", got)
	}
}
