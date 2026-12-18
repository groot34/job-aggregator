.PHONY: run build tidy check-posts

run:
	go run cmd/scraper/main.go

check-posts:
	go run cmd/check-posts/main.go

build:
	go build -o bin/scraper.exe cmd/scraper/main.go

tidy:
	go mod tidy
cd