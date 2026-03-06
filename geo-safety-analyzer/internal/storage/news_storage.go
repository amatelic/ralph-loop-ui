package storage

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// NewsStorage handles news-specific database operations
type NewsStorage struct {
	db *sql.DB
}

// NewNewsStorage creates a new news storage instance
func NewNewsStorage(db *sql.DB) *NewsStorage {
	return &NewsStorage{db: db}
}

// MigrateNewsTables creates news-related database tables
func (ns *NewsStorage) MigrateNewsTables() error {
	queries := []string{
		`CREATE TABLE IF NOT EXISTS news_articles (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			location_id INTEGER NOT NULL,
			title TEXT NOT NULL,
			summary TEXT,
			url TEXT NOT NULL,
			category TEXT NOT NULL CHECK(category IN ('security', 'finance')),
			sub_category TEXT CHECK(sub_category IN ('stocks', 'crypto', 'defi', 'nft', 'general', 'terrorism', 'civil_unrest', 'crime', 'travel_warning', 'natural_disaster')),
			sentiment TEXT NOT NULL CHECK(sentiment IN ('positive', 'negative', 'neutral')),
			score REAL NOT NULL,
			source TEXT NOT NULL,
			region TEXT NOT NULL CHECK(region IN ('usa', 'japan', 'eu', 'global')),
			published_at DATETIME NOT NULL,
			fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (location_id) REFERENCES locations(id)
		)`,
		`CREATE TABLE IF NOT EXISTS sentiment_history (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			location_id INTEGER NOT NULL,
			category TEXT NOT NULL,
			sector TEXT,
			score REAL NOT NULL,
			article_count INTEGER,
			recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (location_id) REFERENCES locations(id)
		)`,
		`CREATE INDEX IF NOT EXISTS idx_news_location ON news_articles(location_id)`,
		`CREATE INDEX IF NOT EXISTS idx_news_category ON news_articles(category, sub_category)`,
		`CREATE INDEX IF NOT EXISTS idx_news_fetched ON news_articles(fetched_at)`,
		`CREATE INDEX IF NOT EXISTS idx_sentiment_location ON sentiment_history(location_id, recorded_at)`,
	}

	for _, query := range queries {
		if _, err := ns.db.Exec(query); err != nil {
			return fmt.Errorf("news migration failed: %w", err)
		}
	}

	return nil
}

// SaveNewsArticle saves a news article to the database
func (ns *NewsStorage) SaveNewsArticle(article *models.NewsArticle) error {
	query := `
		INSERT INTO news_articles 
		(location_id, title, summary, url, category, sub_category, sentiment, score, source, region, published_at, fetched_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`

	_, err := ns.db.Exec(query,
		article.LocationID,
		article.Title,
		article.Summary,
		article.URL,
		article.Category,
		article.SubCategory,
		article.Sentiment,
		article.Score,
		article.Source,
		article.Region,
		article.PublishedAt,
		article.FetchedAt,
	)

	if err != nil {
		return fmt.Errorf("failed to save news article: %w", err)
	}

	return nil
}

// GetNewsByLocation retrieves news articles for a location
func (ns *NewsStorage) GetNewsByLocation(locationID int64, category string, limit int) ([]*models.NewsArticle, error) {
	query := `
		SELECT id, location_id, title, summary, url, category, sub_category, 
			sentiment, score, source, region, published_at, fetched_at
		FROM news_articles
		WHERE location_id = ? AND category = ?
		ORDER BY published_at DESC
		LIMIT ?
	`

	rows, err := ns.db.Query(query, locationID, category, limit)
	if err != nil {
		return nil, fmt.Errorf("failed to query news: %w", err)
	}
	defer rows.Close()

	var articles []*models.NewsArticle
	for rows.Next() {
		article := &models.NewsArticle{}
		var publishedAt, fetchedAt string

		err := rows.Scan(
			&article.ID, &article.LocationID, &article.Title, &article.Summary,
			&article.URL, &article.Category, &article.SubCategory,
			&article.Sentiment, &article.Score, &article.Source,
			&article.Region, &publishedAt, &fetchedAt,
		)
		if err != nil {
			continue
		}

		article.PublishedAt, _ = time.Parse("2006-01-02 15:04:05", publishedAt)
		article.FetchedAt, _ = time.Parse("2006-01-02 15:04:05", fetchedAt)

		articles = append(articles, article)
	}

	return articles, nil
}

// GetLatestNews retrieves the most recent news (within cache window)
func (ns *NewsStorage) GetLatestNews(locationID int64, category string, since time.Time) ([]*models.NewsArticle, error) {
	query := `
		SELECT id, location_id, title, summary, url, category, sub_category, 
			sentiment, score, source, region, published_at, fetched_at
		FROM news_articles
		WHERE location_id = ? AND category = ? AND fetched_at > ?
		ORDER BY published_at DESC
	`

	rows, err := ns.db.Query(query, locationID, category, since)
	if err != nil {
		return nil, fmt.Errorf("failed to query latest news: %w", err)
	}
	defer rows.Close()

	var articles []*models.NewsArticle
	for rows.Next() {
		article := &models.NewsArticle{}
		var publishedAt, fetchedAt string

		err := rows.Scan(
			&article.ID, &article.LocationID, &article.Title, &article.Summary,
			&article.URL, &article.Category, &article.SubCategory,
			&article.Sentiment, &article.Score, &article.Source,
			&article.Region, &publishedAt, &fetchedAt,
		)
		if err != nil {
			continue
		}

		article.PublishedAt, _ = time.Parse("2006-01-02 15:04:05", publishedAt)
		article.FetchedAt, _ = time.Parse("2006-01-02 15:04:05", fetchedAt)

		articles = append(articles, article)
	}

	return articles, nil
}

// SaveSentimentHistory records sentiment for trend analysis
func (ns *NewsStorage) SaveSentimentHistory(history *models.SentimentHistory) error {
	query := `
		INSERT INTO sentiment_history 
		(location_id, category, sector, score, article_count, recorded_at)
		VALUES (?, ?, ?, ?, ?, ?)
	`

	_, err := ns.db.Exec(query,
		history.LocationID,
		history.Category,
		history.Sector,
		history.Score,
		history.ArticleCount,
		history.RecordedAt,
	)

	if err != nil {
		return fmt.Errorf("failed to save sentiment history: %w", err)
	}

	return nil
}

// GetSentimentHistory retrieves sentiment history for trend calculation
func (ns *NewsStorage) GetSentimentHistory(locationID int64, category string, since time.Time) ([]*models.SentimentHistory, error) {
	query := `
		SELECT id, location_id, category, sector, score, article_count, recorded_at
		FROM sentiment_history
		WHERE location_id = ? AND category = ? AND recorded_at > ?
		ORDER BY recorded_at DESC
	`

	rows, err := ns.db.Query(query, locationID, category, since)
	if err != nil {
		return nil, fmt.Errorf("failed to query sentiment history: %w", err)
	}
	defer rows.Close()

	var history []*models.SentimentHistory
	for rows.Next() {
		h := &models.SentimentHistory{}
		var recordedAt string

		err := rows.Scan(
			&h.ID, &h.LocationID, &h.Category, &h.Sector,
			&h.Score, &h.ArticleCount, &recordedAt,
		)
		if err != nil {
			continue
		}

		h.RecordedAt, _ = time.Parse("2006-01-02 15:04:05", recordedAt)
		history = append(history, h)
	}

	return history, nil
}

// GetPreviousSentiment gets the most recent previous sentiment for comparison
func (ns *NewsStorage) GetPreviousSentiment(locationID int64, category string, period string) (*models.SentimentHistory, error) {
	var since time.Time
	switch period {
	case "24h":
		since = time.Now().Add(-48 * time.Hour)
	case "7d":
		since = time.Now().Add(-14 * 24 * time.Hour)
	case "30d":
		since = time.Now().Add(-60 * 24 * time.Hour)
	default:
		since = time.Now().Add(-48 * time.Hour)
	}

	query := `
		SELECT id, location_id, category, sector, score, article_count, recorded_at
		FROM sentiment_history
		WHERE location_id = ? AND category = ? AND recorded_at > ?
		ORDER BY recorded_at DESC
		LIMIT 1 OFFSET 1
	`

	h := &models.SentimentHistory{}
	var recordedAt string

	err := ns.db.QueryRow(query, locationID, category, since).Scan(
		&h.ID, &h.LocationID, &h.Category, &h.Sector,
		&h.Score, &h.ArticleCount, &recordedAt,
	)

	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	h.RecordedAt, _ = time.Parse("2006-01-02 15:04:05", recordedAt)
	return h, nil
}

// CleanOldNews removes news articles older than the specified duration
func (ns *NewsStorage) CleanOldNews(olderThan time.Duration) error {
	cutoff := time.Now().Add(-olderThan)

	query := `DELETE FROM news_articles WHERE fetched_at < ?`
	_, err := ns.db.Exec(query, cutoff)

	if err != nil {
		return fmt.Errorf("failed to clean old news: %w", err)
	}

	return nil
}

// SaveNewsFeed saves an entire news feed (convenience method)
func (ns *NewsStorage) SaveNewsFeed(feed *models.NewsFeed) error {
	// Save finance articles
	for _, article := range feed.FinanceNews {
		if err := ns.SaveNewsArticle(article); err != nil {
			// Continue on error
			continue
		}
	}

	// Save security articles
	for _, article := range feed.SecurityNews {
		if err := ns.SaveNewsArticle(article); err != nil {
			continue
		}
	}

	// Save sentiment history
	if feed.FinanceSummary != nil {
		for _, sector := range feed.FinanceSummary.Sectors {
			history := &models.SentimentHistory{
				LocationID:   feed.Location.ID,
				Category:     "finance",
				Sector:       sector.Sector,
				Score:        sector.Score,
				ArticleCount: sector.ArticleCount,
				RecordedAt:   time.Now(),
			}
			ns.SaveSentimentHistory(history)
		}
	}

	if feed.SecuritySummary != nil {
		history := &models.SentimentHistory{
			LocationID:   feed.Location.ID,
			Category:     "security",
			Score:        feed.SecuritySummary.OverallScore,
			ArticleCount: feed.SecuritySummary.TotalArticles,
			RecordedAt:   time.Now(),
		}
		ns.SaveSentimentHistory(history)
	}

	return nil
}
