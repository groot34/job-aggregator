package parsers

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestParseLinkedInPostHTML(t *testing.T) {
	sampleHTML := `
<html><head>
<script type="application/ld+json">
{
  "@context":"http://schema.org",
  "@type":"SocialMediaPosting",
  "@id":"https://www.linkedin.com/posts/om-ashish-soni_hiring-softwareengineer-sde-activity-7539325424762253312-A7YI",
  "datePublished":"2026-12-17T13:47:35.155Z",
  "headline":"We're hiring Software Development Engineers at Heizen.",
  "articleBody":"We're hiring Software Development Engineers at Heizen.\n0-2 years of experience. Hyderabad, onsite.",
  "author":{
    "name":"Om Soni",
    "image":{"url":"https://media.licdn.com/dms/image/avatar.jpg"}
  },
  "comment":[
    {"text":"Apply Link : https://tinyurl.com/heizen-sde-hiring","author":{"name":"Om Soni"}}
  ]
}
</script>
</head><body></body></html>`

	job, ok := parseLinkedInPostHTML(sampleHTML, "https://www.linkedin.com/feed/update/urn:li:activity:7539325424762253312/")
	if !ok {
		t.Fatalf("expected post to parse successfully")
	}
	if job.ID != "lipost-7539325424762253312" {
		t.Fatalf("unexpected ID: %s", job.ID)
	}
	if job.Source != "LinkedIn Post" {
		t.Fatalf("unexpected source: %s", job.Source)
	}
	if job.Company != "Heizen" {
		t.Fatalf("expected company Heizen, got %q", job.Company)
	}
	if !strings.Contains(job.Title, "Software Development Engineers") {
		t.Fatalf("unexpected title: %q", job.Title)
	}
	if job.URL != "https://tinyurl.com/heizen-sde-hiring" {
		t.Fatalf("expected extracted comment apply link, got %q", job.URL)
	}
	if job.Location != "Hyderabad" {
		t.Fatalf("expected location Hyderabad, got %q", job.Location)
	}
	if job.CompanyLogo != "https://media.licdn.com/dms/image/avatar.jpg" {
		t.Fatalf("unexpected logo: %q", job.CompanyLogo)
	}
}

type serperMockRT struct{}

func (s *serperMockRT) RoundTrip(req *http.Request) (*http.Response, error) {
	body := `{"organic":[
		{"link":"https://www.linkedin.com/posts/om-ashish-soni_hiring-activity-7539325424762253312-A7YI?utm_source=share"},
		{"link":"https://www.linkedin.com/jobs/view/12345"}
	]}`
	return &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(strings.NewReader(body)),
		Header:     make(http.Header),
		Request:    req,
	}, nil
}

func TestDiscoverViaSerper(t *testing.T) {
	client := &http.Client{Transport: &serperMockRT{}}
	urls := DiscoverViaSerper(client, "test-key", []string{`site:linkedin.com/posts "hiring"`})
	if len(urls) != 1 {
		t.Fatalf("expected 1 linkedin post URL, got %d: %v", len(urls), urls)
	}
	want := "https://www.linkedin.com/posts/om-ashish-soni_hiring-activity-7539325424762253312-A7YI"
	if urls[0] != want {
		t.Fatalf("got %q, want %q", urls[0], want)
	}
}

type firecrawlMockRT struct{}

func (f *firecrawlMockRT) RoundTrip(req *http.Request) (*http.Response, error) {
	body := `{"success":true,"data":[
		{"url":"https://www.linkedin.com/posts/om-ashish-soni_hiring-activity-7539325424762253312-A7YI?utm_source=share"},
		{"url":"https://www.linkedin.com/jobs/view/12345"}
	]}`
	return &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(strings.NewReader(body)),
		Header:     make(http.Header),
		Request:    req,
	}, nil
}

func TestDiscoverViaFirecrawl(t *testing.T) {
	client := &http.Client{Transport: &firecrawlMockRT{}}
	urls := DiscoverViaFirecrawl(client, "fc-test-key", []string{`site:linkedin.com/posts "hiring"`})
	if len(urls) != 1 {
		t.Fatalf("expected 1 linkedin post URL, got %d: %v", len(urls), urls)
	}
	want := "https://www.linkedin.com/posts/om-ashish-soni_hiring-activity-7539325424762253312-A7YI"
	if urls[0] != want {
		t.Fatalf("got %q, want %q", urls[0], want)
	}
}
