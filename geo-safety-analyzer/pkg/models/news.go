package models

import (
	"time"
)

// NewsArticle represents a news article with sentiment analysis
type NewsArticle struct {
	ID          int64     `json:"id" db:"id"`
	LocationID  int64     `json:"location_id" db:"location_id"`
	Title       string    `json:"title" db:"title"`
	Summary     string    `json:"summary" db:"summary"`
	URL         string    `json:"url" db:"url"`
	Category    string    `json:"category" db:"category"`         // "security" | "finance"
	SubCategory string    `json:"sub_category" db:"sub_category"` // "stocks" | "crypto" | "defi" | "nft" | "general"
	Sentiment   string    `json:"sentiment" db:"sentiment"`       // "positive" | "negative" | "neutral"
	Score       float64   `json:"score" db:"score"`               // -1.0 to 1.0
	Source      string    `json:"source" db:"source"`             // RSS feed name
	Region      string    `json:"region" db:"region"`             // "usa" | "japan" | "eu" | "global"
	PublishedAt time.Time `json:"published_at" db:"published_at"`
	FetchedAt   time.Time `json:"fetched_at" db:"fetched_at"`
}

// SentimentTrend tracks sentiment changes over time
type SentimentTrend struct {
	ID            int64     `json:"id" db:"id"`
	LocationID    int64     `json:"location_id" db:"location_id"`
	Category      string    `json:"category" db:"category"` // "finance" | "security"
	Sector        string    `json:"sector" db:"sector"`     // "stocks" | "crypto" | "defi" | "nft" | ""
	CurrentScore  float64   `json:"current_score" db:"current_score"`
	PreviousScore float64   `json:"previous_score" db:"previous_score"`
	ChangePercent float64   `json:"change_percent" db:"change_percent"`
	Period        string    `json:"period" db:"period"` // "24h" | "7d" | "30d"
	ArticleCount  int       `json:"article_count" db:"article_count"`
	CalculatedAt  time.Time `json:"calculated_at" db:"calculated_at"`
}

// SectorSentiment represents sentiment for a specific sector
type SectorSentiment struct {
	Sector       string  `json:"sector"`
	Score        float64 `json:"score"`     // -1.0 to 1.0
	Sentiment    string  `json:"sentiment"` // "positive" | "negative" | "neutral"
	ArticleCount int     `json:"article_count"`
}

// SentimentSummary provides overall sentiment breakdown
type SentimentSummary struct {
	Category         string            `json:"category"`
	OverallScore     float64           `json:"overall_score"`
	OverallSentiment string            `json:"overall_sentiment"`
	Sectors          []SectorSentiment `json:"sectors"`
	Trend            *SentimentTrend   `json:"trend,omitempty"`
	TotalArticles    int               `json:"total_articles"`
	LastUpdated      time.Time         `json:"last_updated"`
}

// NewsFeed represents a collection of news for a location
type NewsFeed struct {
	Location        *Location         `json:"location"`
	SecurityNews    []*NewsArticle    `json:"security_news"`
	FinanceNews     []*NewsArticle    `json:"finance_news"`
	FinanceSummary  *SentimentSummary `json:"finance_summary"`
	SecuritySummary *SentimentSummary `json:"security_summary"`
	LastFetched     time.Time         `json:"last_fetched"`
}

// TrendingTopic represents a trending keyword/topic
type TrendingTopic struct {
	Topic     string  `json:"topic"`
	Count     int     `json:"count"`
	Sentiment float64 `json:"sentiment"`
	Category  string  `json:"category"`
}

// SentimentHistory stores historical sentiment data for trend analysis
type SentimentHistory struct {
	ID           int64     `json:"id" db:"id"`
	LocationID   int64     `json:"location_id" db:"location_id"`
	Category     string    `json:"category" db:"category"` // "finance" | "security"
	Sector       string    `json:"sector" db:"sector"`     // "stocks" | "crypto" | "defi" | "nft" | ""
	Score        float64   `json:"score" db:"score"`       // -1.0 to 1.0
	ArticleCount int       `json:"article_count" db:"article_count"`
	RecordedAt   time.Time `json:"recorded_at" db:"recorded_at"`
}
