package parsers

import (
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gocolly/colly/v2"
	"github.com/groot34/job-aggregator/scraper/internal/models"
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

type detailRoundTripper struct {
	handlers map[string]func(*http.Request) *http.Response
	calls    atomic.Int32
}

func (rt *detailRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	rt.calls.Add(1)
	for suffix, fn := range rt.handlers {
		if strings.HasSuffix(req.URL.Path, suffix) {
			return fn(req), nil
		}
	}
	return &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(strings.NewReader("<div>Apply now</div>")),
		Header:     make(http.Header),
		Request:    req,
	}, nil
}

func TestFilterClosedLinkedInJobs(t *testing.T) {
	rt := &detailRoundTripper{
		handlers: map[string]func(*http.Request) *http.Response{
			"/1001": func(req *http.Request) *http.Response {
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`<figcaption class="closed-job">No longer accepting applications</figcaption>`)),
					Header:     make(http.Header),
					Request:    req,
				}
			},
			"/1002": func(req *http.Request) *http.Response {
				return &http.Response{
					StatusCode: http.StatusNotFound,
					Body:       io.NopCloser(strings.NewReader("")),
					Header:     make(http.Header),
					Request:    req,
				}
			},
			"/1003": func(req *http.Request) *http.Response {
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`<button>Apply</button>`)),
					Header:     make(http.Header),
					Request:    req,
				}
			},
			"/1004": func(req *http.Request) *http.Response {
				return &http.Response{
					StatusCode: http.StatusTooManyRequests,
					Body:       io.NopCloser(strings.NewReader("")),
					Header:     make(http.Header),
					Request:    req,
				}
			},
		},
	}

	client := &http.Client{Transport: rt}
	jobs := []models.Job{
		{ID: "li-1001", Source: "LinkedIn", Title: "Closed Text Job"},
		{ID: "li-1002", Source: "LinkedIn", Title: "Deleted 404 Job"},
		{ID: "li-1003", Source: "LinkedIn", Title: "Open Job"},
		{ID: "li-1004", Source: "LinkedIn", Title: "Rate Limited Job"},
		{ID: "yc-999", Source: "YCombinator", Title: "Non-LinkedIn Job"},
	}

	filtered := filterClosedLinkedInJobsWithClient(jobs, client, 0, time.Minute)
	if len(filtered) != 3 {
		t.Fatalf("expected 3 jobs kept, got %d: %+v", len(filtered), filtered)
	}
	if filtered[0].ID != "li-1003" || filtered[1].ID != "li-1004" || filtered[2].ID != "yc-999" {
		t.Fatalf("unexpected kept jobs: %+v", filtered)
	}
}
