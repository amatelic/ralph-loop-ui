# Geo Safety Analyzer

A Go-based CLI tool for analyzing safety data across countries and cities with real-time danger scoring, interactive Bubble Tea TUI, and data export capabilities.

## Features

### 🌍 Geolocation Safety Analysis
- **Multi-source data scraping**: Travel advisories, crime statistics, health risks, natural disasters, terrorism threats
- **Real-time danger scoring**: 1-10 scale across 6 categories
- **City-level granularity**: Analyze specific cities, not just countries
- **Multi-country comparison**: Compare safety across multiple locations

### 📊 Interactive TUI (Bubble Tea)
- **List view**: Browse all locations with sortable table
- **Detail view**: Full score breakdown with progress bars
- **Comparison view**: Side-by-side location comparison
- **Map view**: ASCII world map visualization
- **Keyboard navigation**: Efficient keyboard shortcuts

### 💾 Data Storage
- **SQLite database**: Local storage with 24-hour cache TTL
- **Automatic data expiration**: Refreshes stale data automatically
- **Lookup by name or coordinates**: Flexible location queries

### 📤 Export Options
- **JSON**: Complete data with all fields
- **CSV**: Tabular format for spreadsheet analysis
- **Text/PDF**: Formatted reports with recommendations

## Installation

### From Source
```bash
# Clone the repository
git clone https://github.com/yourusername/geo-safety-analyzer.git
cd geo-safety-analyzer

# Download dependencies
make deps

# Build
make build

# Install to PATH
make install
```

### Pre-built Binaries
Download from the releases page for your platform:
- macOS (Intel/Apple Silicon)
- Linux (AMD64)
- Windows (AMD64)

## Usage

### Interactive TUI Mode
```bash
safety-analyzer serve
```

### Command Line

#### Analyze a Single Location
```bash
safety-analyzer analyze "Paris"
safety-analyzer analyze "Tokyo, Japan"
safety-analyzer analyze "New York"
```

#### Compare Multiple Locations
```bash
safety-analyzer compare "Paris" "London" "Tokyo"
safety-analyzer compare "Sydney" "Singapore" "Melbourne"
```

#### List Cached Locations
```bash
safety-analyzer list
```

#### Export Data
```bash
# Export as JSON
safety-analyzer export "Tokyo" -f json -o tokyo_safety.json

# Export as CSV
safety-analyzer export "Paris" -f csv -o paris_safety.csv

# Export as formatted report
safety-analyzer export "London" -f pdf -o london_safety.txt
```

#### Update All Cached Data
```bash
safety-analyzer update
```

## Danger Score Categories

Scores range from 1-10 (1 = safest, 10 = most dangerous):

| Category | Weight | Description |
|----------|--------|-------------|
| **Crime** | 25% | Crime rates and safety statistics |
| **Political** | 20% | Political stability and travel advisories |
| **Health** | 15% | Disease risks and healthcare quality |
| **Disaster** | 15% | Natural disaster risks (earthquake, flood, etc.) |
| **Terrorism** | 15% | Terrorism threat levels |
| **Infrastructure** | 10% | Road safety, building standards, utilities |

### Risk Levels

- 🟢 **Low (1-3)**: Generally safe for travelers
- 🟡 **Moderate (3-6)**: Exercise normal caution
- 🟠 **High (6-7.5)**: Exercise increased caution
- 🔴 **Extreme (7.5-10)**: Avoid non-essential travel

## TUI Keyboard Shortcuts

### Navigation
- `↑/k` - Move up
- `↓/j` - Move down
- `Enter` - View location details

### Views
- `c` - Compare selected locations
- `m` - Show world map view
- `r` - Refresh data

### Actions
- `e` - Export current view
- `h` - Show help
- `Esc` - Go back
- `q/Ctrl+c` - Quit

## Configuration

Create a config file at `~/.safety-analyzer.yaml`:

```yaml
# Database location
database_path: ~/.local/share/safety-analyzer/data.db

# Cache TTL in hours
cache_ttl_hours: 24

# Scraper settings
scraper:
  timeout_seconds: 30
  max_retries: 3
  rate_limit_ms: 1000
  concurrent_requests: 5

# Scoring weights (must sum to 1.0)
scorer_weights:
  crime: 0.25
  political: 0.20
  health: 0.15
  disaster: 0.15
  terrorism: 0.15
  infrastructure: 0.10

# API keys (optional - for real data sources)
api_keys:
  travel_advisory: "your-key-here"
  news_api: "your-key-here"
  geocoding: "your-key-here"
```

## Data Sources

Currently includes simulated data for demonstration. To use real data:

1. **Travel Advisories**: US State Department, UK FCO
2. **Crime Statistics**: UNODC, local police departments
3. **Health Data**: WHO, CDC travel notices
4. **Disaster Data**: USGS Earthquakes, GDACS
5. **Geocoding**: OpenStreetMap Nominatim, Google Maps

## Development

### Project Structure
```
.
├── cmd/safety-analyzer/    # Main entry point
├── internal/
│   ├── config/             # Configuration management
│   ├── exporter/           # Export formats (JSON, CSV, PDF)
│   ├── scorer/             # Danger scoring algorithm
│   ├── scraper/            # Data scraping from sources
│   ├── storage/            # SQLite database operations
│   └── tui/                # Bubble Tea TUI
├── pkg/models/             # Data models
├── go.mod                  # Go module definition
├── Makefile                # Build automation
└── README.md               # This file
```

### Building

```bash
# Standard build
make build

# Cross-platform builds
make build-all

# Run tests
make test

# Format code
make fmt

# Run linter
make lint
```

### Adding New Data Sources

1. Implement the `Scraper` interface in `internal/scraper/`
2. Add scraper to `Manager.scrapers` slice
3. Update confidence calculation in scorer

## API Keys (Optional)

Set via environment variables or config file:

```bash
export SAFETY_TRAVEL_ADVISORY_KEY="your-key"
export SAFETY_NEWS_API_KEY="your-key"
export SAFETY_GEOCODING_KEY="your-key"
```

## License

MIT License - See LICENSE file for details

## Disclaimer

This tool provides safety assessments based on available data sources. Always consult official government travel advisories before making travel decisions. Safety scores are estimates and should not be the sole basis for travel planning.