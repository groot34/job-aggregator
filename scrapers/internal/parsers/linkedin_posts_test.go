package parsers

import (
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
