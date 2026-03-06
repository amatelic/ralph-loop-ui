package news

// RSSSource represents a single RSS feed source
type RSSSource struct {
	Name     string
	URL      string
	Region   string // "usa" | "japan" | "eu" | "global"
	Category string // "security" | "finance"
	Priority int    // Higher = fetched first
}

// GetSecuritySources returns security-focused RSS feeds by region
func GetSecuritySources() []RSSSource {
	return []RSSSource{
		// USA Security Sources
		{
			Name:     "Travel.State.Gov",
			URL:      "https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html",
			Region:   "usa",
			Category: "security",
			Priority: 10,
		},
		{
			Name:     "BBC World Security",
			URL:      "http://feeds.bbci.co.uk/news/world/rss.xml",
			Region:   "usa",
			Category: "security",
			Priority: 8,
		},
		{
			Name:     "Reuters Security",
			URL:      "https://www.reuters.com/news/security",
			Region:   "usa",
			Category: "security",
			Priority: 7,
		},

		// Japan Security Sources
		{
			Name:     "Japan Times",
			URL:      "https://www.japantimes.co.jp/feed/",
			Region:   "japan",
			Category: "security",
			Priority: 9,
		},
		{
			Name:     "US Embassy Tokyo",
			URL:      "https://jp.usembassy.gov/feed/",
			Region:   "japan",
			Category: "security",
			Priority: 10,
		},

		// EU Security Sources
		{
			Name:     "Reuters Europe",
			URL:      "https://www.reuters.com/news/europe",
			Region:   "eu",
			Category: "security",
			Priority: 8,
		},
		{
			Name:     "BBC Europe",
			URL:      "http://feeds.bbci.co.uk/news/world/europe/rss.xml",
			Region:   "eu",
			Category: "security",
			Priority: 7,
		},

		// Global Security
		{
			Name:     "Global Security News",
			URL:      "https://feeds.feedburner.com/GlobalSecurityNews",
			Region:   "global",
			Category: "security",
			Priority: 5,
		},
	}
}

// GetFinanceSources returns finance-focused RSS feeds by region
func GetFinanceSources() []RSSSource {
	return []RSSSource{
		// USA Finance - Stocks
		{
			Name:     "Bloomberg Markets",
			URL:      "https://feeds.bloomberg.com/markets/news.rss",
			Region:   "usa",
			Category: "finance",
			Priority: 10,
		},
		{
			Name:     "Yahoo Finance",
			URL:      "https://finance.yahoo.com/news/rssindex",
			Region:   "usa",
			Category: "finance",
			Priority: 9,
		},
		{
			Name:     "MarketWatch",
			URL:      "https://www.marketwatch.com/rss/topstories",
			Region:   "usa",
			Category: "finance",
			Priority: 8,
		},
		{
			Name:     "CNBC Finance",
			URL:      "https://www.cnbc.com/id/10000664/device/rss/rss.html",
			Region:   "usa",
			Category: "finance",
			Priority: 7,
		},

		// USA Finance - Crypto
		{
			Name:     "CoinDesk",
			URL:      "https://www.coindesk.com/arc/outboundfeeds/rss/",
			Region:   "usa",
			Category: "finance",
			Priority: 10,
		},
		{
			Name:     "CoinTelegraph",
			URL:      "https://cointelegraph.com/rss",
			Region:   "usa",
			Category: "finance",
			Priority: 9,
		},
		{
			Name:     "The Block",
			URL:      "https://www.theblock.co/rss.xml",
			Region:   "usa",
			Category: "finance",
			Priority: 8,
		},
		{
			Name:     "DeFi Pulse",
			URL:      "https://defipulse.com/blog/feed/",
			Region:   "usa",
			Category: "finance",
			Priority: 7,
		},

		// Japan Finance - Stocks
		{
			Name:     "Nikkei Asian Review",
			URL:      "https://asia.nikkei.com/rss/news",
			Region:   "japan",
			Category: "finance",
			Priority: 10,
		},
		{
			Name:     "Japan Times Business",
			URL:      "https://www.japantimes.co.jp/business/feed/",
			Region:   "japan",
			Category: "finance",
			Priority: 8,
		},

		// Japan Finance - Crypto
		{
			Name:     "CoinPost Japan",
			URL:      "https://coinpost.jp/?feed=rss2",
			Region:   "japan",
			Category: "finance",
			Priority: 9,
		},
		{
			Name:     "Cointelegraph Japan",
			URL:      "https://jp.cointelegraph.com/rss",
			Region:   "japan",
			Category: "finance",
			Priority: 8,
		},

		// EU Finance - Stocks
		{
			Name:     "Financial Times",
			URL:      "https://www.ft.com/rss/home/uk",
			Region:   "eu",
			Category: "finance",
			Priority: 10,
		},
		{
			Name:     "Reuters European Markets",
			URL:      "https://www.reuters.com/news/europemarkets",
			Region:   "eu",
			Category: "finance",
			Priority: 9,
		},

		// EU Finance - Crypto
		{
			Name:     "Cointelegraph Europe",
			URL:      "https://cointelegraph.com/tags/europe/rss",
			Region:   "eu",
			Category: "finance",
			Priority: 8,
		},
		{
			Name:     "CryptoCompare",
			URL:      "https://www.cryptocompare.com/api/data/news/",
			Region:   "eu",
			Category: "finance",
			Priority: 7,
		},

		// Global Finance
		{
			Name:     "Investing.com",
			URL:      "https://www.investing.com/rss/news.rss",
			Region:   "global",
			Category: "finance",
			Priority: 6,
		},
		{
			Name:     "CryptoNews",
			URL:      "https://cryptonews.com/news/feed",
			Region:   "global",
			Category: "finance",
			Priority: 7,
		},
	}
}

// GetAllSources returns all RSS sources
func GetAllSources() []RSSSource {
	security := GetSecuritySources()
	finance := GetFinanceSources()
	return append(security, finance...)
}

// GetSourcesByRegion returns sources filtered by region
func GetSourcesByRegion(region string) []RSSSource {
	var filtered []RSSSource
	for _, source := range GetAllSources() {
		if source.Region == region || region == "global" {
			filtered = append(filtered, source)
		}
	}
	return filtered
}

// GetSourcesByCategory returns sources filtered by category
func GetSourcesByCategory(category string) []RSSSource {
	var filtered []RSSSource
	for _, source := range GetAllSources() {
		if source.Category == category {
			filtered = append(filtered, source)
		}
	}
	return filtered
}
