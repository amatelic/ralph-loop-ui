package storage

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"time"

	"github.com/user/geo-safety-analyzer/pkg/models"
	_ "modernc.org/sqlite"
)

// Storage handles all database operations
type Storage struct {
	db *sql.DB
}

// New creates a new storage instance
func New(dbPath string) (*Storage, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("failed to open database: %w", err)
	}

	if err := db.Ping(); err != nil {
		return nil, fmt.Errorf("failed to ping database: %w", err)
	}

	s := &Storage{db: db}

	if err := s.migrate(); err != nil {
		return nil, fmt.Errorf("failed to migrate database: %w", err)
	}

	return s, nil
}

// Close closes the database connection
func (s *Storage) Close() error {
	return s.db.Close()
}

// migrate creates database tables
func (s *Storage) migrate() error {
	queries := []string{
		`CREATE TABLE IF NOT EXISTS locations (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL UNIQUE,
			country TEXT,
			type TEXT NOT NULL CHECK(type IN ('country', 'city')),
			latitude REAL,
			longitude REAL,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS safety_data (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			location_id INTEGER NOT NULL,
			crime_data TEXT,
			political_data TEXT,
			health_data TEXT,
			disaster_data TEXT,
			terrorism_data TEXT,
			infrastructure_data TEXT,
			data_sources TEXT,
			scraped_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			expires_at DATETIME,
			FOREIGN KEY (location_id) REFERENCES locations(id)
		)`,
		`CREATE TABLE IF NOT EXISTS score_results (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			location_id INTEGER NOT NULL,
			overall_score REAL NOT NULL,
			category_scores TEXT,
			confidence REAL,
			trend REAL,
			risk_level TEXT,
			recommendations TEXT,
			calculated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (location_id) REFERENCES locations(id)
		)`,
		`CREATE TABLE IF NOT EXISTS incidents (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			location_id INTEGER NOT NULL,
			type TEXT NOT NULL,
			severity INTEGER CHECK(severity BETWEEN 1 AND 5),
			title TEXT NOT NULL,
			description TEXT,
			date DATETIME,
			source TEXT,
			url TEXT,
			FOREIGN KEY (location_id) REFERENCES locations(id)
		)`,
		`CREATE INDEX IF NOT EXISTS idx_locations_name ON locations(name)`,
		`CREATE INDEX IF NOT EXISTS idx_locations_country ON locations(country)`,
		`CREATE INDEX IF NOT EXISTS idx_safety_data_location ON safety_data(location_id)`,
		`CREATE INDEX IF NOT EXISTS idx_safety_data_expires ON safety_data(expires_at)`,
		`CREATE INDEX IF NOT EXISTS idx_score_results_location ON score_results(location_id)`,
		`CREATE INDEX IF NOT EXISTS idx_incidents_location ON incidents(location_id)`,
		// News tables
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
		if _, err := s.db.Exec(query); err != nil {
			return fmt.Errorf("migration failed: %w", err)
		}
	}

	return nil
}

// SaveLocation saves or updates a location
func (s *Storage) SaveLocation(loc *models.Location) error {
	query := `
		INSERT INTO locations (name, country, type, latitude, longitude)
		VALUES (?, ?, ?, ?, ?)
		ON CONFLICT(name) DO UPDATE SET
			country = excluded.country,
			type = excluded.type,
			latitude = excluded.latitude,
			longitude = excluded.longitude
		RETURNING id
	`

	return s.db.QueryRow(query, loc.Name, loc.Country, loc.Type, loc.Latitude, loc.Longitude).Scan(&loc.ID)
}

// GetLocation retrieves a location by name
func (s *Storage) GetLocation(name string) (*models.Location, error) {
	query := `SELECT id, name, country, type, latitude, longitude, created_at FROM locations WHERE name = ?`

	loc := &models.Location{}
	var createdAt string

	err := s.db.QueryRow(query, name).Scan(
		&loc.ID, &loc.Name, &loc.Country, &loc.Type,
		&loc.Latitude, &loc.Longitude, &createdAt,
	)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("location not found: %s", name)
	}
	if err != nil {
		return nil, fmt.Errorf("failed to get location: %w", err)
	}

	loc.CreatedAt, _ = time.Parse("2006-01-02 15:04:05", createdAt)
	return loc, nil
}

// GetAllLocations retrieves all cached locations
func (s *Storage) GetAllLocations() ([]*models.Location, error) {
	query := `SELECT id, name, country, type, latitude, longitude, created_at FROM locations ORDER BY name`

	rows, err := s.db.Query(query)
	if err != nil {
		return nil, fmt.Errorf("failed to query locations: %w", err)
	}
	defer rows.Close()

	var locations []*models.Location
	for rows.Next() {
		loc := &models.Location{}
		var createdAt string

		err := rows.Scan(
			&loc.ID, &loc.Name, &loc.Country, &loc.Type,
			&loc.Latitude, &loc.Longitude, &createdAt,
		)
		if err != nil {
			continue
		}

		loc.CreatedAt, _ = time.Parse("2006-01-02 15:04:05", createdAt)
		locations = append(locations, loc)
	}

	return locations, nil
}

// SaveSafetyData saves safety data and score
func (s *Storage) SaveSafetyData(data *models.SafetyData, score *models.ScoreResult) error {
	// Save location first
	if err := s.SaveLocation(data.Location); err != nil {
		return fmt.Errorf("failed to save location: %w", err)
	}

	data.LocationID = data.Location.ID

	// Serialize complex types
	crimeJSON, _ := json.Marshal(data.CrimeData)
	politicalJSON, _ := json.Marshal(data.PoliticalData)
	healthJSON, _ := json.Marshal(data.HealthData)
	disasterJSON, _ := json.Marshal(data.DisasterData)
	terrorismJSON, _ := json.Marshal(data.TerrorismData)
	infraJSON, _ := json.Marshal(data.Infrastructure)
	sourcesJSON, _ := json.Marshal(data.DataSources)

	// Insert safety data
	query := `
		INSERT INTO safety_data (
			location_id, crime_data, political_data, health_data,
			disaster_data, terrorism_data, infrastructure_data,
			data_sources, scraped_at, expires_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`

	_, err := s.db.Exec(query,
		data.LocationID, crimeJSON, politicalJSON, healthJSON,
		disasterJSON, terrorismJSON, infraJSON, sourcesJSON,
		data.ScrapedAt, data.ExpiresAt,
	)
	if err != nil {
		return fmt.Errorf("failed to save safety data: %w", err)
	}

	// Insert score result
	score.LocationID = data.LocationID
	categoryJSON, _ := json.Marshal(score.Categories)
	recommendationsJSON, _ := json.Marshal(score.Recommendations)

	scoreQuery := `
		INSERT INTO score_results (
			location_id, overall_score, category_scores, confidence,
			trend, risk_level, recommendations, calculated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`

	_, err = s.db.Exec(scoreQuery,
		score.LocationID, score.Overall, categoryJSON, score.Confidence,
		score.Trend, score.RiskLevel, recommendationsJSON, score.CalculatedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to save score: %w", err)
	}

	return nil
}

// GetLatestData retrieves the latest safety data for a location
func (s *Storage) GetLatestData(locationID int64) (*struct {
	Location     *models.Location
	OverallScore float64
	UpdatedAt    time.Time
}, error) {
	query := `
		SELECT sr.overall_score, sr.calculated_at, l.name, l.country
		FROM score_results sr
		JOIN locations l ON sr.location_id = l.id
		WHERE sr.location_id = ?
		ORDER BY sr.calculated_at DESC
		LIMIT 1
	`

	result := &struct {
		Location     *models.Location
		OverallScore float64
		UpdatedAt    time.Time
	}{
		Location: &models.Location{ID: locationID},
	}

	var calculatedAt string
	err := s.db.QueryRow(query, locationID).Scan(
		&result.OverallScore, &calculatedAt,
		&result.Location.Name, &result.Location.Country,
	)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("no data found for location")
	}
	if err != nil {
		return nil, fmt.Errorf("failed to get latest data: %w", err)
	}

	result.UpdatedAt, _ = time.Parse("2006-01-02 15:04:05", calculatedAt)
	return result, nil
}

// GetSafetyData retrieves full safety data by location name
func (s *Storage) GetSafetyData(locationName string) (*models.SafetyData, *models.ScoreResult, error) {
	loc, err := s.GetLocation(locationName)
	if err != nil {
		return nil, nil, err
	}

	// Get latest safety data
	query := `
		SELECT id, crime_data, political_data, health_data,
			disaster_data, terrorism_data, infrastructure_data,
			data_sources, scraped_at, expires_at
		FROM safety_data
		WHERE location_id = ?
		ORDER BY scraped_at DESC
		LIMIT 1
	`

	data := &models.SafetyData{LocationID: loc.ID, Location: loc}
	var id int64
	var crimeJSON, politicalJSON, healthJSON, disasterJSON, terrorismJSON, infraJSON, sourcesJSON string
	var scrapedAt, expiresAt string

	err = s.db.QueryRow(query, loc.ID).Scan(
		&id, &crimeJSON, &politicalJSON, &healthJSON,
		&disasterJSON, &terrorismJSON, &infraJSON, &sourcesJSON,
		&scrapedAt, &expiresAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil, fmt.Errorf("no safety data found")
	}
	if err != nil {
		return nil, nil, fmt.Errorf("failed to get safety data: %w", err)
	}

	data.ID = id
	data.ScrapedAt, _ = time.Parse("2006-01-02 15:04:05", scrapedAt)
	data.ExpiresAt, _ = time.Parse("2006-01-02 15:04:05", expiresAt)

	// Deserialize
	json.Unmarshal([]byte(crimeJSON), &data.CrimeData)
	json.Unmarshal([]byte(politicalJSON), &data.PoliticalData)
	json.Unmarshal([]byte(healthJSON), &data.HealthData)
	json.Unmarshal([]byte(disasterJSON), &data.DisasterData)
	json.Unmarshal([]byte(terrorismJSON), &data.TerrorismData)
	json.Unmarshal([]byte(infraJSON), &data.Infrastructure)
	json.Unmarshal([]byte(sourcesJSON), &data.DataSources)

	// Get score
	scoreQuery := `
		SELECT overall_score, category_scores, confidence, trend, risk_level, recommendations
		FROM score_results
		WHERE location_id = ?
		ORDER BY calculated_at DESC
		LIMIT 1
	`

	score := &models.ScoreResult{LocationID: loc.ID}
	var categoryJSON, recommendationsJSON string

	err = s.db.QueryRow(scoreQuery, loc.ID).Scan(
		&score.Overall, &categoryJSON, &score.Confidence,
		&score.Trend, &score.RiskLevel, &recommendationsJSON,
	)
	if err != nil && err != sql.ErrNoRows {
		return nil, nil, fmt.Errorf("failed to get score: %w", err)
	}

	if err == nil {
		json.Unmarshal([]byte(categoryJSON), &score.Categories)
		json.Unmarshal([]byte(recommendationsJSON), &score.Recommendations)
	}

	return data, score, nil
}

// GetExpiredData retrieves data that needs refreshing
func (s *Storage) GetExpiredData(before time.Time) ([]int64, error) {
	query := `SELECT DISTINCT location_id FROM safety_data WHERE expires_at < ?`

	rows, err := s.db.Query(query, before)
	if err != nil {
		return nil, fmt.Errorf("failed to query expired data: %w", err)
	}
	defer rows.Close()

	var locationIDs []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err == nil {
			locationIDs = append(locationIDs, id)
		}
	}

	return locationIDs, nil
}
