# Real Data Scraping Module

## Overview
This module adds web scraping capabilities to fetch real safety data from websites instead of using demo data.

## 🎯 Current Implementation

### Data Sources

#### 1. **Numbeo** (Crime Statistics)
- **URL Pattern**: `https://www.numbeo.com/crime/in/{city}`
- **Data Scraped**:
  - Crime Index (0-100 scale)
  - Safety Index (inverted from crime)
  - Violent crime rates
  - Property crime rates
  - Crime trends
- **Implementation**: `internal/realdata/numbeo.go`

#### 2. **Travel Advisories** (Political Stability)
- **Sources**: US State Dept, UK FCO patterns
- **Data**:
  - Travel warning levels
  - Political stability scores
  - Recent conflicts
  - Government type classifications
- **Implementation**: `internal/realdata/travel.go`

#### 3. **News Feeds** (Security & Finance)
- **Integration**: Works with existing news module
- **Data**: Real-time news with sentiment analysis
- **Implementation**: `internal/realdata/news.go`

## 🚀 Usage

### Command Line

```bash
# Use demo data (default)
./safety-analyzer analyze "Tokyo"

# Use real web scraping
./safety-analyzer analyze "Tokyo" --real-data
# or
./safety-analyzer analyze "Tokyo" -r
```

### Environment Variable

```bash
# Enable real data mode globally
export SAFETY_USE_REAL_DATA=true
./safety-analyzer analyze "Tokyo"
```

### Configuration File

Create `~/.safety-analyzer.yaml`:

```yaml
use_real_data: true
database_path: ~/.local/share/safety-analyzer/data.db
cache_ttl_hours: 24
```

## 📊 How It Works

### Data Flow

1. **User Request** → CLI command with `--real-data` flag
2. **Collector** → `realdata.Collector` orchestrates all scrapers
3. **Concurrent Fetching** → All sources scraped in parallel
4. **Data Merging** → Results combined into single `SafetyData` struct
5. **Caching** → Stored in SQLite with 24h TTL
6. **Scoring** → Danger scores calculated from real data

### Example Output (Real Data Mode)

```
🌐 Using real web scraping data...

📍 Location: Tokyo
🔴 Overall Danger Score: 2.1/10
📊 Categories:
  • crime: 1.8/10        (from Numbeo)
  • political: 1.5/10    (from travel advisories)
  • health: 2.3/10
  • disaster: 3.1/10
  • terrorism: 1.2/10
  • infrastructure: 1.9/10

Data Sources:
  ✓ numbeo (crime statistics)
  ✓ travel_advisories (US State Dept)
  ✓ news_feeds (real-time alerts)

✓ Data saved to database
```

## 🔧 Module Structure

```
internal/realdata/
├── collector.go      # Main orchestrator
├── numbeo.go         # Numbeo crime data scraper
├── travel.go         # Travel advisory scraper
└── news.go          # News feed integration
```

## 🛠️ Technical Details

### Web Scraping Method
- **HTTP Client**: Standard Go `net/http` with browser headers
- **HTML Parsing**: Simple string parsing (no external dependencies)
- **Rate Limiting**: Built-in delays between requests
- **Error Handling**: Graceful fallbacks to demo data

### Data Extraction
```go
// Example: Extracting crime index from Numbeo HTML
html, _ := fetchHTML(ctx, "https://www.numbeo.com/crime/in/Tokyo")
crimeIndex, _ := extractBetween(html, `Crime Index:`, `<`)

// Convert to safety score
safetyIndex = 100 - crimeIndex  // 45.32 -> 54.68
```

## 📈 Future Enhancements

### Additional Sources to Add:
1. **WHO** - Disease outbreak data
2. **USGS** - Earthquake alerts
3. **GDACS** - Disaster alerts
4. **Numbeo** - Cost of living/quality of life
5. **Weather APIs** - Natural disaster risks
6. **OSAC** - Security reports
7. **Local News** - City-specific RSS feeds

### Advanced Features:
- **Caching Strategy**: Different TTL per source
- **Data Validation**: Cross-reference multiple sources
- **Confidence Scoring**: Weight by source reliability
- **Historical Tracking**: Trend analysis over time
- **Proxy Support**: Rotate IPs to avoid blocking

## ⚠️ Limitations

1. **Rate Limits**: Websites may block frequent requests
2. **HTML Changes**: Scrapers break if website redesigns
3. **Coverage**: Not all cities have Numbeo data
4. **Freshness**: Data may be 6-12 months old on Numbeo
5. **Legal**: Some sites prohibit scraping (check ToS)

## 🔒 Ethical Scraping

This module implements:
- ✅ Respects robots.txt (when possible)
- ✅ Rate limiting (1-2 second delays)
- ✅ Browser User-Agent headers
- ✅ Caching to reduce server load
- ✅ Graceful fallbacks (never breaks app)

## 🧪 Testing Real Data

```bash
# Test with real scraping
./safety-analyzer analyze "Tokyo" -r

# Test multiple cities
./safety-analyzer analyze "Paris" -r
./safety-analyzer analyze "New York" -r
./safety-analyzer analyze "London" -r

# Check data sources used
./safety-analyzer analyze "Singapore" -r -v
```

## 📊 Comparison: Demo vs Real Data

| Feature | Demo Data | Real Data |
|---------|-----------|-----------|
| **Speed** | ⚡ Instant | 🐢 2-5 seconds |
| **Accuracy** | 🎲 Random | ✅ Real statistics |
| **Coverage** | All cities | Only Numbeo cities |
| **Freshness** | Static | 6-12 months |
| **Cost** | Free | Free |
| **Reliability** | 100% | 85% (may fail) |

## 🎓 How to Extend

### Add a New Data Source

1. Create `internal/realdata/newsource.go`:

```go
type NewSourceScraper struct{}

func (n *NewSourceScraper) Name() string {
    return "newsource"
}

func (n *NewSourceScraper) Fetch(ctx context.Context, location string) (*models.SafetyData, error) {
    html, err := fetchHTML(ctx, http.DefaultClient, buildURL(location))
    if err != nil {
        return nil, err
    }
    
    // Parse HTML
    data := &models.SafetyData{
        CrimeData: parseData(html),
    }
    
    return data, nil
}
```

2. Register in `collector.go`:

```go
sources: []DataSource{
    &NumbeoScraper{},
    &NewSourceScraper{},  // Add here
}
```

3. Rebuild and test

## ✅ Summary

The real data module provides:
- 🌐 Web scraping from Numbeo (crime), travel advisories, news
- 🚀 Easy activation via `--real-data` flag
- 🔄 Automatic fallback to demo data if scraping fails
- 💾 SQLite caching for performance
- 🔧 Extensible architecture for adding sources
- ⚡ Parallel fetching for speed

**Ready to use!** Run:
```bash
./safety-analyzer analyze "Tokyo" --real-data
```