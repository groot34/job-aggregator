package parsers

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/gocolly/colly/v2"
	"github.com/groot34/job-aggregator/scraper/internal/models"
)

// LinkedInPostsParser discovers recent public LinkedIn hiring posts via search
// and parses their SocialMediaPosting JSON-LD metadata for fresher roles.
type LinkedInPostsParser struct{}

func (p *LinkedInPostsParser) Name() string {
	return "LinkedIn Posts"
}

type socialMediaPostingLD struct {
	Type          string `json:"@type"`
	ID            string `json:"@id"`
	DatePublished string `json:"datePublished"`
	Headline      string `json:"headline"`
	ArticleBody   string `json:"articleBody"`
	Author        struct {
		Name  string `json:"name"`
		URL   string `json:"url"`
		Image struct {
			URL string `json:"url"`
		} `json:"image"`
	} `json:"author"`
	Comment []struct {
		Text   string `json:"text"`
		Author struct {
			Name string `json:"name"`
		} `json:"author"`
	} `json:"comment"`
}

var (
	ddgPostURLRe    = regexp.MustCompile(`linkedin\.com/posts/[a-zA-Z0-9_%-]+`)
	hiringAtRe      = regexp.MustCompile(`(?i)\bhiring\s+(?:for\s+)?(?:a\s+|an\s+)?([a-z0-9\s/\-+().]{3,60}?)\s+(?:at|@)\s+([A-Z][A-Za-z0-9&.\- ]{1,40})`)
	externalURLRe   = regexp.MustCompile(`https?://[^\s<>"')\]]+`)
	jsonLDScriptRe  = regexp.MustCompile(`(?s)<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>`)
	postActivityIDRe = regexp.MustCompile(`activity-(\d+)`)
)

// DefaultLinkedInPostQueries returns the search queries used to discover public hiring posts.
func DefaultLinkedInPostQueries() []string {
	return []string{
		`site:linkedin.com/posts "hiring" "software" "fresher"`,
		`site:linkedin.com/posts "hiring" "SDE" ("0-2" OR "0-1" OR "fresher")`,
		`site:linkedin.com/posts "hiring" ("software engineer" OR "software developer") ("0-2" OR "intern" OR "fresher") "india"`,
		`site:linkedin.com/posts "hiring" ("backend" OR "frontend" OR "full stack") ("fresher" OR "0-2" OR "intern") "india"`,
	}
}

func (p *LinkedInPostsParser) Parse(arg string) ([]models.Job, error) {
	fmt.Println("🔌 Fetching hiring posts from LinkedIn...")

	queries := DefaultLinkedInPostQueries()

	client := &http.Client{Timeout: 15 * time.Second}
	postURLs := discoverLinkedInPostURLs(client, queries)
	fmt.Printf("🔎 Discovered %d candidate LinkedIn hiring posts\n", len(postURLs))

	var jobs []models.Job
	seenIDs := make(map[string]bool)
	seenTitleCompany := make(map[string]bool)

	c := colly.NewCollector(
		colly.UserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"),
		colly.AllowURLRevisit(),
	)
	_ = c.Limit(&colly.LimitRule{
		DomainGlob:  "*linkedin.*",
		Delay:       2 * time.Second,
		RandomDelay: 1 * time.Second,
	})
	c.SetRequestTimeout(15 * time.Second)

	c.OnResponse(func(r *colly.Response) {
		job, ok := parseLinkedInPostHTML(string(r.Body), r.Request.URL.String())
		if !ok {
			return
		}
		if seenIDs[job.ID] {
			return
		}
		seenIDs[job.ID] = true
		dedupeKey := NormalizeDedupeKey(job.Title, job.Company)
		if seenTitleCompany[dedupeKey] {
			return
		}
		seenTitleCompany[dedupeKey] = true
		jobs = append(jobs, job)
	})

	c.OnRequest(func(r *colly.Request) {
		r.Headers.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
		r.Headers.Set("Accept-Language", "en-US,en;q=0.9")
	})

	consecutive429s := 0
	for _, postURL := range postURLs {
		if err := visitWithRetry(c, postURL, 1, 4*time.Second); err != nil {
			if strings.Contains(err.Error(), "429") || strings.Contains(err.Error(), "Too Many Requests") {
				consecutive429s++
				if consecutive429s >= 3 {
					fmt.Println("⏳ LinkedIn Posts rate-limited; stopping further post fetches for this run")
					break
				}
			}
			continue
		}
		consecutive429s = 0
	}

	fmt.Printf("✅ Found %d hiring posts from LinkedIn\n", len(jobs))
	return jobs, nil
}

func discoverLinkedInPostURLs(client *http.Client, queries []string) []string {
	if serperKey := strings.TrimSpace(os.Getenv("SERPER_API_KEY")); serperKey != "" {
		if urls := DiscoverViaSerper(client, serperKey, queries); len(urls) > 0 {
			return urls
		}
	}
	if firecrawlKey := strings.TrimSpace(os.Getenv("FIRECRAWL_API_KEY")); firecrawlKey != "" {
		if urls := DiscoverViaFirecrawl(client, firecrawlKey, queries); len(urls) > 0 {
			return urls
		}
	}
	return discoverViaDuckDuckGoLite(client, queries)
}

type firecrawlSearchItem struct {
	URL string `json:"url"`
}

type firecrawlSearchResponse struct {
	Success bool            `json:"success"`
	Data    json.RawMessage `json:"data"`
}

// DiscoverViaFirecrawl searches for public LinkedIn hiring post URLs using the Firecrawl v2 Search API.
func DiscoverViaFirecrawl(client *http.Client, apiKey string, queries []string) []string {
	seen := make(map[string]bool)
	var urls []string

	for _, q := range queries {
		payload, err := json.Marshal(map[string]any{
			"query": q,
			"limit": 10,
			"tbs":   "qdr:w",
		})
		if err != nil {
			continue
		}

		req, err := http.NewRequest(http.MethodPost, "https://api.firecrawl.dev/v2/search", bytes.NewReader(payload))
		if err != nil {
			continue
		}
		req.Header.Set("Authorization", "Bearer "+apiKey)
		req.Header.Set("Content-Type", "application/json")

		resp, err := client.Do(req)
		if err != nil {
			continue
		}
		bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
		resp.Body.Close()
		if err != nil || resp.StatusCode != http.StatusOK {
			fmt.Printf("⚠️ Firecrawl search failed (%d) for query: %s\n", resp.StatusCode, q)
			continue
		}

		var parsed firecrawlSearchResponse
		if err := json.Unmarshal(bodyBytes, &parsed); err != nil {
			continue
		}

		var items []firecrawlSearchItem
		if err := json.Unmarshal(parsed.Data, &items); err != nil {
			var v2Data struct {
				Web []firecrawlSearchItem `json:"web"`
			}
			if err2 := json.Unmarshal(parsed.Data, &v2Data); err2 == nil {
				items = v2Data.Web
			}
		}

		for _, item := range items {
			link := strings.TrimSpace(item.URL)
			if !strings.Contains(link, "linkedin.com/posts/") && !strings.Contains(link, "linkedin.com/feed/update/") {
				continue
			}
			clean := cleanLinkedInURL(link)
			if !seen[clean] {
				seen[clean] = true
				urls = append(urls, clean)
			}
		}
	}

	return urls
}

type serperSearchResponse struct {
	Organic []struct {
		Link string `json:"link"`
	} `json:"organic"`
}

// DiscoverViaSerper searches for public LinkedIn hiring post URLs using the Serper.dev Google Search API.
func DiscoverViaSerper(client *http.Client, apiKey string, queries []string) []string {
	seen := make(map[string]bool)
	var urls []string

	for _, q := range queries {
		payload, err := json.Marshal(map[string]any{
			"q":   q,
			"gl":  "in",
			"tbs": "qdr:w",
			"num": 10,
		})
		if err != nil {
			continue
		}

		req, err := http.NewRequest(http.MethodPost, "https://google.serper.dev/search", bytes.NewReader(payload))
		if err != nil {
			continue
		}
		req.Header.Set("X-API-KEY", apiKey)
		req.Header.Set("Content-Type", "application/json")

		resp, err := client.Do(req)
		if err != nil {
			continue
		}
		bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
		resp.Body.Close()
		if err != nil || resp.StatusCode != http.StatusOK {
			fmt.Printf("⚠️ Serper search failed (%d) for query: %s\n", resp.StatusCode, q)
			continue
		}

		var parsed serperSearchResponse
		if err := json.Unmarshal(bodyBytes, &parsed); err != nil {
			continue
		}
		for _, item := range parsed.Organic {
			link := strings.TrimSpace(item.Link)
			if !strings.Contains(link, "linkedin.com/posts/") && !strings.Contains(link, "linkedin.com/feed/update/") {
				continue
			}
			clean := cleanLinkedInURL(link)
			if !seen[clean] {
				seen[clean] = true
				urls = append(urls, clean)
			}
		}
	}

	return urls
}

func discoverViaDuckDuckGoLite(client *http.Client, queries []string) []string {
	seen := make(map[string]bool)
	var urls []string

	for i, q := range queries {
		if i > 0 {
			time.Sleep(1500 * time.Millisecond)
		}
		form := url.Values{}
		form.Set("q", q)

		req, err := http.NewRequest(http.MethodPost, "https://lite.duckduckgo.com/lite/", strings.NewReader(form.Encode()))
		if err != nil {
			continue
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

		resp, err := client.Do(req)
		if err != nil {
			continue
		}
		bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
		resp.Body.Close()
		if err != nil || resp.StatusCode != http.StatusOK {
			continue
		}

		decoded, err := url.QueryUnescape(string(bodyBytes))
		if err != nil {
			decoded = string(bodyBytes)
		}

		for _, m := range ddgPostURLRe.FindAllString(decoded, -1) {
			full := "https://www." + strings.TrimRight(m, `.,;)/\"'`)
			if !seen[full] {
				seen[full] = true
				urls = append(urls, full)
			}
		}
	}

	return urls
}

func parseLinkedInPostHTML(html, fallbackURL string) (models.Job, bool) {
	matches := jsonLDScriptRe.FindAllStringSubmatch(html, -1)
	for _, m := range matches {
		rawJSON := strings.TrimSpace(m[1])
		if !strings.Contains(rawJSON, "SocialMediaPosting") {
			continue
		}
		var ld socialMediaPostingLD
		if err := json.Unmarshal([]byte(rawJSON), &ld); err != nil {
			continue
		}
		if ld.Type != "SocialMediaPosting" || strings.TrimSpace(ld.ArticleBody) == "" {
			continue
		}

		body := strings.TrimSpace(ld.ArticleBody)
		lowerBody := strings.ToLower(body)
		if !strings.Contains(lowerBody, "hiring") && !strings.Contains(lowerBody, "looking for") && !strings.Contains(lowerBody, "opening") {
			continue
		}
		if IsClosedListing(body) {
			return models.Job{}, false
		}

		postedAt := time.Now()
		if ld.DatePublished != "" {
			if t, err := time.Parse(time.RFC3339, ld.DatePublished); err == nil {
				postedAt = t
			}
		}

		postURL := ld.ID
		if postURL == "" {
			postURL = fallbackURL
		}

		actID := ""
		if sub := postActivityIDRe.FindStringSubmatch(postURL); len(sub) >= 2 {
			actID = sub[1]
		} else {
			actID = getIDFromURL(postURL)
		}

		title, company := extractTitleAndCompany(ld.Headline, body, ld.Author.Name)
		location := extractPostLocation(body)
		applyLink := extractApplyLink(body, ld.Comment)

		desc := body
		if ld.Author.Name != "" {
			desc = fmt.Sprintf("Posted by %s\n\n%s", ld.Author.Name, desc)
		}
		if applyLink != "" {
			desc = fmt.Sprintf("Direct Apply Link: %s\n\n%s", applyLink, desc)
		}

		targetURL := postURL
		if applyLink != "" {
			targetURL = applyLink
		}

		isRemote := strings.Contains(lowerBody, "remote") || strings.Contains(lowerBody, "wfh") || strings.Contains(lowerBody, "hybrid")

		return models.Job{
			ID:          "lipost-" + actID,
			Title:       title,
			Company:     company,
			CompanyLogo: ld.Author.Image.URL,
			Location:    location,
			URL:         cleanLinkedInURL(targetURL),
			Source:      "LinkedIn Post",
			PostedAt:    postedAt,
			ScrapedAt:   time.Now(),
			Description: desc,
			Remote:      isRemote,
			Tags:        []string{"linkedin-post", "hiring-post"},
		}, true
	}

	return models.Job{}, false
}

func extractTitleAndCompany(headline, body, authorName string) (string, string) {
	if sub := hiringAtRe.FindStringSubmatch(body); len(sub) >= 3 {
		role := strings.TrimSpace(sub[1])
		comp := strings.Trim(strings.TrimSpace(sub[2]), ".,!?:;")
		if role != "" && comp != "" {
			return role, comp
		}
	}

	title := strings.TrimSpace(headline)
	if title == "" {
		firstLine := strings.Split(body, "\n")[0]
		title = strings.TrimSpace(firstLine)
	}
	if len(title) > 90 {
		title = strings.TrimSpace(title[:87]) + "..."
	}

	company := strings.TrimSpace(authorName)
	if company == "" {
		company = "LinkedIn Post"
	}
	return title, company
}

func extractPostLocation(body string) string {
	lower := strings.ToLower(body)
	cities := []string{"Bengaluru", "Bangalore", "Hyderabad", "Pune", "Mumbai", "Delhi", "Gurugram", "Gurgaon", "Noida", "Chennai", "Kolkata", "Remote", "India"}
	var found []string
	for _, city := range cities {
		if strings.Contains(lower, strings.ToLower(city)) {
			found = append(found, city)
			if len(found) == 2 {
				break
			}
		}
	}
	if len(found) > 0 {
		return strings.Join(found, ", ")
	}
	return "India"
}

func extractApplyLink(body string, comments []struct {
	Text   string `json:"text"`
	Author struct {
		Name string `json:"name"`
	} `json:"author"`
}) string {
	checkText := func(text string) string {
		for _, raw := range externalURLRe.FindAllString(text, -1) {
			u := strings.TrimRight(raw, ".,;:!?)")
			lower := strings.ToLower(u)
			if strings.Contains(lower, "linkedin.com/in/") || strings.Contains(lower, "linkedin.com/company/") || strings.Contains(lower, "linkedin.com/signup") {
				continue
			}
			return u
		}
		return ""
	}

	if link := checkText(body); link != "" {
		return link
	}
	for _, c := range comments {
		if link := checkText(c.Text); link != "" {
			return link
		}
	}
	return ""
}
