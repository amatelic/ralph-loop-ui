package news

import (
	"context"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// Scraper fetches and processes news from RSS feeds
type Scraper struct {
	client      *http.Client
	classifier  *ArticleClassifier
	sentiment   *SentimentAnalyzer
	sources     []RSSSource
	maxArticles int
}

// RSSItem represents a single RSS item
type RSSItem struct {
	Title       string `xml:"title"`
	Description string `xml:"description"`
	Link        string `xml:"link"`
	PubDate     string `xml:"pubDate"`
}

// RSSChannel represents an RSS channel
type RSSChannel struct {
	Items []RSSItem `xml:"item"`
}

// RSSFeed represents a complete RSS feed
type RSSFeed struct {
	Channel RSSChannel `xml:"channel"`
}

// NewScraper creates a new news scraper
func NewScraper(timeout time.Duration, maxArticles int) *Scraper {
	return &Scraper{
		client: &http.Client{
			Timeout: timeout,
		},
		classifier:  NewArticleClassifier(),
		sentiment:   NewSentimentAnalyzer(),
		sources:     GetAllSources(),
		maxArticles: maxArticles,
	}
}

// FetchNews fetches news for a specific location
func (s *Scraper) FetchNews(ctx context.Context, location *models.Location, minFinance, minSecurity int) (*models.NewsFeed, error) {
	feed := &models.NewsFeed{
		Location:    location,
		LastFetched: time.Now(),
	}

	var mu sync.Mutex
	var wg sync.WaitGroup

	// Process sources concurrently
	for _, source := range s.sources {
		wg.Add(1)
		go func(src RSSSource) {
			defer wg.Done()

			articles, err := s.fetchSource(ctx, src, location)
			if err != nil {
				return
			}

			mu.Lock()
			defer mu.Unlock()

			if src.Category == "finance" {
				feed.FinanceNews = append(feed.FinanceNews, articles...)
			} else {
				feed.SecurityNews = append(feed.SecurityNews, articles...)
			}
		}(source)
	}

	wg.Wait()

	// Sort and limit articles
	feed.FinanceNews = s.limitArticles(feed.FinanceNews, minFinance)
	feed.SecurityNews = s.limitArticles(feed.SecurityNews, minSecurity)

	// Calculate sentiment summaries
	if len(feed.FinanceNews) > 0 {
		feed.FinanceSummary = s.sentiment.CalculateSentimentSummary(feed.FinanceNews, "finance")
	}
	if len(feed.SecurityNews) > 0 {
		feed.SecuritySummary = s.sentiment.CalculateSentimentSummary(feed.SecurityNews, "security")
	}

	return feed, nil
}

// fetchSource fetches articles from a single RSS source
func (s *Scraper) fetchSource(ctx context.Context, source RSSSource, location *models.Location) ([]*models.NewsArticle, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", source.URL, nil)
	if err != nil {
		return nil, err
	}

	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	// Parse RSS
	var rss RSSFeed
	if err := xml.Unmarshal(body, &rss); err != nil {
		// Try Atom format
		return s.parseAtomFeed(body, source, location)
	}

	var articles []*models.NewsArticle
	for _, item := range rss.Channel.Items {
		article := s.createArticle(item, source, location)
		if article != nil {
			articles = append(articles, article)
		}
	}

	return articles, nil
}

// parseAtomFeed parses Atom format feeds
func (s *Scraper) parseAtomFeed(body []byte, source RSSSource, location *models.Location) ([]*models.NewsArticle, error) {
	// Simplified Atom parsing - in production would use proper library
	// For now, return empty to avoid errors
	return []*models.NewsArticle{}, nil
}

// createArticle creates a NewsArticle from RSS data
func (s *Scraper) createArticle(item RSSItem, source RSSSource, location *models.Location) *models.NewsArticle {
	// Check relevance to location
	content := strings.ToLower(item.Title + " " + item.Description)
	locationName := strings.ToLower(location.Name)

	// Simple relevance check
	if !strings.Contains(content, locationName) {
		// Check for country
		if location.Country != "" {
			countryName := strings.ToLower(location.Country)
			if !strings.Contains(content, countryName) {
				return nil
			}
		} else {
			return nil
		}
	}

	// Parse date
	pubDate := time.Now()
	if item.PubDate != "" {
		// Try common RSS date formats
		formats := []string{
			time.RFC1123,
			time.RFC1123Z,
			time.RFC3339,
			"Mon, _2 Jan 2006 15:04:05 MST",
		}

		for _, format := range formats {
			if t, err := time.Parse(format, item.PubDate); err == nil {
				pubDate = t
				break
			}
		}
	}

	// Create article
	article := &models.NewsArticle{
		LocationID:  location.ID,
		Title:       item.Title,
		Summary:     cleanHTML(item.Description),
		URL:         item.Link,
		Category:    source.Category,
		Region:      source.Region,
		PublishedAt: pubDate,
		FetchedAt:   time.Now(),
		Source:      source.Name,
	}

	// Classify
	s.classifier.Classify(article)

	// Analyze sentiment
	s.sentiment.AnalyzeArticle(article)

	return article
}

// limitArticles limits the number of articles and sorts by date
func (s *Scraper) limitArticles(articles []*models.NewsArticle, limit int) []*models.NewsArticle {
	// Sort by published date (newest first)
	for i := 0; i < len(articles)-1; i++ {
		for j := i + 1; j < len(articles); j++ {
			if articles[i].PublishedAt.Before(articles[j].PublishedAt) {
				articles[i], articles[j] = articles[j], articles[i]
			}
		}
	}

	// Limit
	if len(articles) > limit {
		return articles[:limit]
	}
	return articles
}

// cleanHTML removes HTML tags from text
func cleanHTML(text string) string {
	// Simple HTML tag removal
	var result strings.Builder
	inTag := false

	for _, char := range text {
		switch char {
		case '<':
			inTag = true
		case '>':
			inTag = false
		default:
			if !inTag {
				result.WriteRune(char)
			}
		}
	}

	return strings.TrimSpace(result.String())
}

// GetDemoNewsFeed creates a demo news feed with simulated data
func GetDemoNewsFeed(location *models.Location) *models.NewsFeed {
	scraper := NewScraper(30*time.Second, 15)

	feed := &models.NewsFeed{
		Location:    location,
		LastFetched: time.Now(),
	}

	// Generate demo finance articles
	financeArticles := []*models.NewsArticle{
		{
			Title:       "Bitcoin Breaks $48,000 Resistance on ETF Inflows",
			Summary:     "Bitcoin surged past $48,000 as spot ETF inflows continue to drive institutional adoption. Analysts remain bullish on the cryptocurrency's outlook.",
			URL:         "https://example.com/bitcoin-rally",
			Category:    "finance",
			SubCategory: "crypto",
			Sentiment:   "positive",
			Score:       0.75,
			Source:      "CoinDesk",
			Region:      "usa",
			PublishedAt: time.Now().Add(-2 * time.Hour),
		},
		{
			Title:       "Nikkei 225 Hits 34-Year High on Tech Rally",
			Summary:     "Japanese stocks surged as technology companies reported strong earnings. The Nikkei 225 index reached its highest level since 1990.",
			URL:         "https://example.com/nikkei-high",
			Category:    "finance",
			SubCategory: "stocks",
			Sentiment:   "positive",
			Score:       0.82,
			Source:      "Nikkei Asian Review",
			Region:      "japan",
			PublishedAt: time.Now().Add(-3 * time.Hour),
		},
		{
			Title:       "DeFi Total Value Locked Surpasses $50 Billion",
			Summary:     "Decentralized finance protocols see renewed interest as TVL climbs above $50B. Ethereum remains the dominant blockchain for DeFi applications.",
			URL:         "https://example.com/defi-tvl",
			Category:    "finance",
			SubCategory: "defi",
			Sentiment:   "positive",
			Score:       0.68,
			Source:      "DeFi Pulse",
			Region:      "usa",
			PublishedAt: time.Now().Add(-5 * time.Hour),
		},
		{
			Title:       "NFT Market Shows Signs of Recovery",
			Summary:     "Trading volume for non-fungible tokens increased 25% this quarter. Blue-chip collections leading the recovery.",
			URL:         "https://example.com/nft-recovery",
			Category:    "finance",
			SubCategory: "nft",
			Sentiment:   "positive",
			Score:       0.45,
			Source:      "OpenSea",
			Region:      "global",
			PublishedAt: time.Now().Add(-8 * time.Hour),
		},
		{
			Title:       "European Markets Retreat on Inflation Concerns",
			Summary:     "Major European indices declined as inflation data exceeds expectations. Investors await ECB policy decisions.",
			URL:         "https://example.com/eu-markets",
			Category:    "finance",
			SubCategory: "stocks",
			Sentiment:   "negative",
			Score:       -0.42,
			Source:      "Financial Times",
			Region:      "eu",
			PublishedAt: time.Now().Add(-10 * time.Hour),
		},
		{
			Title:       "Ethereum Gas Fees Spike During Network Congestion",
			Summary:     "Transaction costs on Ethereum reached monthly highs due to increased DeFi activity. Layer 2 solutions seeing increased adoption.",
			URL:         "https://example.com/eth-gas",
			Category:    "finance",
			SubCategory: "crypto",
			Sentiment:   "negative",
			Score:       -0.35,
			Source:      "The Block",
			Region:      "usa",
			PublishedAt: time.Now().Add(-12 * time.Hour),
		},
	}

	// Add location-specific context to titles
	for _, article := range financeArticles {
		article.LocationID = location.ID
		if !strings.Contains(article.Title, location.Name) {
			article.Title = article.Title + " - Impact on " + location.Name
		}
	}

	feed.FinanceNews = financeArticles
	feed.FinanceSummary = scraper.sentiment.CalculateSentimentSummary(financeArticles, "finance")

	// Generate demo security articles
	securityArticles := []*models.NewsArticle{
		{
			Title:       "Travel Advisory: Exercise Normal Precautions in " + location.Name,
			Summary:     "The security situation remains stable. No significant threats reported. Standard travel precautions recommended.",
			URL:         "https://example.com/advisory",
			Category:    "security",
			SubCategory: "travel_warning",
			Sentiment:   "positive",
			Score:       0.25,
			Source:      "Travel.State.Gov",
			Region:      "usa",
			PublishedAt: time.Now().Add(-1 * time.Hour),
		},
		{
			Title:       "Peaceful Protests Expected in Downtown " + location.Name,
			Summary:     "Local authorities have approved demonstrations this weekend. Traffic disruptions expected in city center.",
			URL:         "https://example.com/protests",
			Category:    "security",
			SubCategory: "civil_unrest",
			Sentiment:   "neutral",
			Score:       0.0,
			Source:      "Local News",
			Region:      "global",
			PublishedAt: time.Now().Add(-6 * time.Hour),
		},
		{
			Title:       "Minor Earthquake Reported Near " + location.Name + " - No Damage",
			Summary:     "A magnitude 3.2 earthquake was detected with epicenter 50km away. No injuries or property damage reported.",
			URL:         "https://example.com/earthquake",
			Category:    "security",
			SubCategory: "natural_disaster",
			Sentiment:   "neutral",
			Score:       0.1,
			Source:      "USGS",
			Region:      "global",
			PublishedAt: time.Now().Add(-24 * time.Hour),
		},
	}

	for _, article := range securityArticles {
		article.LocationID = location.ID
	}

	feed.SecurityNews = securityArticles
	feed.SecuritySummary = scraper.sentiment.CalculateSentimentSummary(securityArticles, "security")

	return feed
}
