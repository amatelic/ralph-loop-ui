package news

import (
	"strings"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// ArticleClassifier categorizes news articles into sub-categories
type ArticleClassifier struct {
	cryptoKeywords   []string
	defiKeywords     []string
	nftKeywords      []string
	stocksKeywords   []string
	securityKeywords []string
}

// NewArticleClassifier creates a new classifier with keyword lists
func NewArticleClassifier() *ArticleClassifier {
	return &ArticleClassifier{
		cryptoKeywords: []string{
			"bitcoin", "btc", "ethereum", "eth", "crypto", "cryptocurrency",
			"blockchain", "altcoin", "token", "coin", "mining", "wallet",
			"exchange", "binance", "coinbase", "ripple", "xrp", "solana",
			"cardano", "ada", "polkadot", "chainlink", "litecoin", "monero",
		},
		defiKeywords: []string{
			"defi", "decentralized finance", "yield farming", "liquidity",
			"staking", "dao", "dex", "uniswap", "aave", "compound",
			"makerdao", "sushiswap", "curve", "yearn", "lending",
			"borrowing", "stablecoin", "smart contract", "protocol",
		},
		nftKeywords: []string{
			"nft", "non-fungible", "collectible", "opensea", "rarible",
			"digital art", "crypto art", "metaverse", "gaming nft",
			"pfp", "profile picture", "mint", "drop", "collection",
		},
		stocksKeywords: []string{
			"stock", "shares", "equity", "nasdaq", "nyse", "dow",
			"s&p", "index", "etf", "mutual fund", "dividend", "earnings",
			"revenue", "ipo", "merger", "acquisition", "bull market",
			"bear market", "rally", "correction", "bullish", "bearish",
			"nikkei", "ftse", "dax", "cac", "hang seng", "msci",
		},
		securityKeywords: []string{
			"attack", "terrorism", "terrorist", "bomb", "explosion",
			"shooting", "violence", "kidnapping", "hostage", "hijack",
			"protest", "demonstration", "riot", "unrest", "civil disorder",
			"curfew", "emergency", "evacuation", "warning", "alert",
			"advisory", "danger", "threat", "conflict", "war", "military",
			"police", "security forces", "checkpoints", "travel warning",
			"do not travel", "reconsider travel", "exercise caution",
		},
	}
}

// Classify categorizes an article based on its content
func (ac *ArticleClassifier) Classify(article *models.NewsArticle) {
	text := strings.ToLower(article.Title + " " + article.Summary)

	switch article.Category {
	case "finance":
		article.SubCategory = ac.classifyFinance(text)
	case "security":
		article.SubCategory = ac.classifySecurity(text)
	default:
		article.SubCategory = "general"
	}
}

// classifyFinance determines finance sub-category
func (ac *ArticleClassifier) classifyFinance(text string) string {
	scores := make(map[string]int)

	// Count keyword matches
	for _, kw := range ac.nftKeywords {
		if strings.Contains(text, kw) {
			scores["nft"]++
		}
	}

	for _, kw := range ac.defiKeywords {
		if strings.Contains(text, kw) {
			scores["defi"]++
		}
	}

	for _, kw := range ac.cryptoKeywords {
		if strings.Contains(text, kw) {
			scores["crypto"]++
		}
	}

	for _, kw := range ac.stocksKeywords {
		if strings.Contains(text, kw) {
			scores["stocks"]++
		}
	}

	// Find highest score
	maxScore := 0
	bestCategory := "general"

	for category, score := range scores {
		if score > maxScore {
			maxScore = score
			bestCategory = category
		}
	}

	return bestCategory
}

// classifySecurity determines security sub-category
func (ac *ArticleClassifier) classifySecurity(text string) string {
	// Check for specific security categories
	if strings.Contains(text, "terror") || strings.Contains(text, "bomb") ||
		strings.Contains(text, "attack") || strings.Contains(text, "shooting") {
		return "terrorism"
	}

	if strings.Contains(text, "protest") || strings.Contains(text, "demonstration") ||
		strings.Contains(text, "riot") || strings.Contains(text, "unrest") {
		return "civil_unrest"
	}

	if strings.Contains(text, "crime") || strings.Contains(text, "theft") ||
		strings.Contains(text, "robbery") || strings.Contains(text, "violence") {
		return "crime"
	}

	if strings.Contains(text, "travel advisory") || strings.Contains(text, "warning") ||
		strings.Contains(text, "alert") || strings.Contains(text, "embassy") {
		return "travel_warning"
	}

	if strings.Contains(text, "earthquake") || strings.Contains(text, "flood") ||
		strings.Contains(text, "hurricane") || strings.Contains(text, "tsunami") ||
		strings.Contains(text, "disaster") {
		return "natural_disaster"
	}

	return "general"
}

// DetermineCategory determines if article is security or finance related
func (ac *ArticleClassifier) DetermineCategory(text string) string {
	securityScore := 0
	financeScore := 0

	text = strings.ToLower(text)

	// Count security keywords
	for _, kw := range ac.securityKeywords {
		if strings.Contains(text, kw) {
			securityScore++
		}
	}

	// Count finance keywords
	allFinanceKeywords := append(ac.cryptoKeywords, ac.defiKeywords...)
	allFinanceKeywords = append(allFinanceKeywords, ac.nftKeywords...)
	allFinanceKeywords = append(allFinanceKeywords, ac.stocksKeywords...)

	for _, kw := range allFinanceKeywords {
		if strings.Contains(text, kw) {
			financeScore++
		}
	}

	if securityScore > financeScore {
		return "security"
	} else if financeScore > 0 {
		return "finance"
	}

	return "general"
}

// IsLocationRelevant checks if article is relevant to a specific location
func (ac *ArticleClassifier) IsLocationRelevant(article *models.NewsArticle, locationName string) bool {
	text := strings.ToLower(article.Title + " " + article.Summary)
	locationName = strings.ToLower(locationName)

	// Direct match
	if strings.Contains(text, locationName) {
		return true
	}

	// Check for country variations
	countryMappings := map[string][]string{
		"usa":       {"united states", "us", "america", "american"},
		"japan":     {"japanese", "tokyo", "osaka", "kyoto"},
		"uk":        {"united kingdom", "britain", "british", "england", "london"},
		"germany":   {"german", "berlin", "munich"},
		"france":    {"french", "paris"},
		"china":     {"chinese", "beijing", "shanghai"},
		"singapore": {"singaporean"},
		"australia": {"australian", "sydney", "melbourne"},
	}

	if variations, ok := countryMappings[locationName]; ok {
		for _, variation := range variations {
			if strings.Contains(text, variation) {
				return true
			}
		}
	}

	return false
}
