package main

import (
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/groot34/job-aggregator/scraper/internal/parsers"
	"github.com/groot34/job-aggregator/scraper/internal/skills"
	"github.com/joho/godotenv"
)

func main() {
	if err := godotenv.Load(); err != nil {
		_ = godotenv.Load("scrapers/.env")
	}

	client := &http.Client{Timeout: 15 * time.Second}
	queries := parsers.DefaultLinkedInPostQueries()

	serperKey := strings.TrimSpace(os.Getenv("SERPER_API_KEY"))
	firecrawlKey := strings.TrimSpace(os.Getenv("FIRECRAWL_API_KEY"))

	fmt.Printf("🔑 SERPER_API_KEY set: %v | FIRECRAWL_API_KEY set: %v\n\n", serperKey != "", firecrawlKey != "")

	if serperKey != "" {
		fmt.Println("🧪 Testing Serper discovery (1 query)...")
		urls := parsers.DiscoverViaSerper(client, serperKey, queries[:1])
		fmt.Printf("   Serper returned %d LinkedIn post URLs\n", len(urls))
		for i, u := range urls {
			if i >= 3 {
				break
			}
			fmt.Printf("   - %s\n", u)
		}
		fmt.Println()
	}

	if firecrawlKey != "" {
		fmt.Println("🧪 Testing Firecrawl discovery (1 query)...")
		urls := parsers.DiscoverViaFirecrawl(client, firecrawlKey, queries[:1])
		fmt.Printf("   Firecrawl returned %d LinkedIn post URLs\n", len(urls))
		for i, u := range urls {
			if i >= 3 {
				break
			}
			fmt.Printf("   - %s\n", u)
		}
		fmt.Println()
	}

	fmt.Println("🧪 Running full LinkedInPostsParser.Parse() (dry-run, not pushing to DB)...")
	p := &parsers.LinkedInPostsParser{}
	jobs, err := p.Parse("")
	if err != nil {
		fmt.Printf("❌ Parse error: %v\n", err)
		os.Exit(1)
	}

	passed := 0
	for _, j := range jobs {
		fullText := j.Title + " " + j.Description + " " + strings.Join(j.Tags, " ")
		if skills.IsSoftwareJob(fullText) && skills.IsFresherJob(j.Title, j.Description) {
			passed++
			if passed <= 5 {
				fmt.Printf("   ✅ [%s] %s @ %s (%s) -> %s\n", j.Source, j.Title, j.Company, j.Location, j.URL)
			}
		}
	}
	fmt.Printf("\n📊 Summary: %d posts parsed, %d passed software+fresher filters.\n", len(jobs), passed)
}
