package news

import (
	"regexp"
	"strings"
	"time"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// SentimentAnalyzer performs sentiment analysis on news articles
type SentimentAnalyzer struct {
	positiveWords map[string]float64
	negativeWords map[string]float64
	intensifiers  map[string]float64
	negations     []string
}

// NewSentimentAnalyzer creates a new analyzer with pre-built word lists
func NewSentimentAnalyzer() *SentimentAnalyzer {
	return &SentimentAnalyzer{
		positiveWords: buildPositiveWordList(),
		negativeWords: buildNegativeWordList(),
		intensifiers:  buildIntensifiers(),
		negations:     []string{"not", "no", "never", "neither", "nobody", "nothing", "nowhere", "hardly", "barely", "scarcely"},
	}
}

// Analyze performs sentiment analysis on text
func (sa *SentimentAnalyzer) Analyze(text string) (sentiment string, score float64) {
	text = strings.ToLower(text)
	words := tokenize(text)

	var totalScore float64
	var wordCount int

	for i, word := range words {
		score := 0.0

		// Check positive words
		if weight, ok := sa.positiveWords[word]; ok {
			score = weight
		}

		// Check negative words
		if weight, ok := sa.negativeWords[word]; ok {
			score = -weight
		}

		// Apply intensifiers (e.g., "very good")
		if i > 0 {
			if intensifier, ok := sa.intensifiers[words[i-1]]; ok {
				score *= intensifier
			}
		}

		// Apply negations (e.g., "not good")
		if i > 0 && contains(sa.negations, words[i-1]) {
			score *= -0.5
		}

		if score != 0 {
			totalScore += score
			wordCount++
		}
	}

	if wordCount == 0 {
		return "neutral", 0.0
	}

	// Calculate average score
	avgScore := totalScore / float64(wordCount)

	// Normalize to -1.0 to 1.0 range
	avgScore = clamp(avgScore, -1.0, 1.0)

	// Determine sentiment category
	if avgScore > 0.25 {
		return "positive", avgScore
	} else if avgScore < -0.25 {
		return "negative", avgScore
	}

	return "neutral", avgScore
}

// AnalyzeArticle analyzes a news article and sets its sentiment
func (sa *SentimentAnalyzer) AnalyzeArticle(article *models.NewsArticle) {
	text := article.Title + " " + article.Summary
	sentiment, score := sa.Analyze(text)
	article.Sentiment = sentiment
	article.Score = score
}

// CalculateSentimentSummary calculates overall sentiment for a list of articles
func (sa *SentimentAnalyzer) CalculateSentimentSummary(articles []*models.NewsArticle, category string) *models.SentimentSummary {
	if len(articles) == 0 {
		return &models.SentimentSummary{
			Category:         category,
			OverallScore:     0,
			OverallSentiment: "neutral",
			TotalArticles:    0,
		}
	}

	var totalScore float64
	sectorScores := make(map[string][]float64)
	sectorCounts := make(map[string]int)

	for _, article := range articles {
		totalScore += article.Score

		// Track by sub-category
		sector := article.SubCategory
		if sector == "" {
			sector = "general"
		}
		sectorScores[sector] = append(sectorScores[sector], article.Score)
		sectorCounts[sector]++
	}

	overallScore := totalScore / float64(len(articles))

	// Build sector sentiments
	var sectors []models.SectorSentiment
	for sector, scores := range sectorScores {
		var sectorTotal float64
		for _, s := range scores {
			sectorTotal += s
		}
		avgScore := sectorTotal / float64(len(scores))

		sectors = append(sectors, models.SectorSentiment{
			Sector:       sector,
			Score:        avgScore,
			Sentiment:    scoreToSentiment(avgScore),
			ArticleCount: sectorCounts[sector],
		})
	}

	return &models.SentimentSummary{
		Category:         category,
		OverallScore:     overallScore,
		OverallSentiment: scoreToSentiment(overallScore),
		Sectors:          sectors,
		TotalArticles:    len(articles),
		LastUpdated:      time.Now(),
	}
}

// CalculateTrend calculates sentiment trend comparing current to historical
func (sa *SentimentAnalyzer) CalculateTrend(currentScore, previousScore float64, period string) *models.SentimentTrend {
	changePercent := 0.0
	if previousScore != 0 {
		changePercent = ((currentScore - previousScore) / abs(previousScore)) * 100
	}

	return &models.SentimentTrend{
		CurrentScore:  currentScore,
		PreviousScore: previousScore,
		ChangePercent: changePercent,
		Period:        period,
		CalculatedAt:  time.Now(),
	}
}

// ExtractTrendingTopics extracts trending keywords from articles
func (sa *SentimentAnalyzer) ExtractTrendingTopics(articles []*models.NewsArticle, minCount int) []models.TrendingTopic {
	topicCounts := make(map[string]int)
	topicSentiments := make(map[string]float64)
	topicCategories := make(map[string]string)

	// Finance keywords to track
	financeKeywords := []string{
		"bitcoin", "ethereum", "crypto", "blockchain", "defi", "nft",
		"stock", "market", "bull", "bear", "rally", "crash", "surge",
		"fed", "interest rate", "inflation", "recession", "growth",
		"etf", "ipo", "merger", "acquisition", "earnings", "profit",
	}

	// Security keywords to track
	securityKeywords := []string{
		"attack", "terrorism", "protest", "demonstration", "unrest",
		"conflict", "war", "military", "bomb", "explosion", "shooting",
		"kidnapping", "crime", "violence", "alert", "warning", "advisory",
	}

	for _, article := range articles {
		text := strings.ToLower(article.Title + " " + article.Summary)

		// Check finance keywords
		for _, keyword := range financeKeywords {
			if strings.Contains(text, keyword) {
				topicCounts[keyword]++
				topicSentiments[keyword] += article.Score
				topicCategories[keyword] = "finance"
			}
		}

		// Check security keywords
		for _, keyword := range securityKeywords {
			if strings.Contains(text, keyword) {
				topicCounts[keyword]++
				topicSentiments[keyword] += article.Score
				topicCategories[keyword] = "security"
			}
		}
	}

	// Build trending topics
	var topics []models.TrendingTopic
	for topic, count := range topicCounts {
		if count >= minCount {
			avgSentiment := topicSentiments[topic] / float64(count)
			topics = append(topics, models.TrendingTopic{
				Topic:     topic,
				Count:     count,
				Sentiment: avgSentiment,
				Category:  topicCategories[topic],
			})
		}
	}

	return topics
}

// Helper functions

func buildPositiveWordList() map[string]float64 {
	return map[string]float64{
		// Finance - Stocks
		"surge": 0.8, "rally": 0.8, "bull": 0.7, "growth": 0.7, "gain": 0.6,
		"profit": 0.7, "beat": 0.6, "strong": 0.6, "rise": 0.5, "up": 0.5,
		"high": 0.5, "soar": 0.9, "rocket": 0.9, "moon": 0.9, "breakout": 0.8,
		"outperform": 0.7, "upgrade": 0.6, "buy": 0.5, "opportunity": 0.6,

		// Finance - Crypto
		"adoption": 0.7, "mainstream": 0.6, "institutional": 0.6,
		"partnership": 0.6, "listing": 0.6, "integration": 0.5,

		// General
		"good": 0.5, "great": 0.7, "excellent": 0.8, "amazing": 0.9,
		"successful": 0.7, "boost": 0.6, "recover": 0.5, "stabilize": 0.5,
		"improve": 0.6, "positive": 0.6, "optimistic": 0.7, "confident": 0.6,

		// Security
		"safe": 0.6, "secure": 0.6, "stable": 0.5, "peace": 0.7, "calm": 0.5,
	}
}

func buildNegativeWordList() map[string]float64 {
	return map[string]float64{
		// Finance - Stocks
		"crash": 0.9, "collapse": 0.9, "bear": 0.7, "drop": 0.6, "fall": 0.6,
		"loss": 0.7, "miss": 0.6, "weak": 0.6, "down": 0.5, "low": 0.5,
		"dump": 0.8, "plunge": 0.8, "tank": 0.8, "sell-off": 0.7,
		"underperform": 0.7, "downgrade": 0.6, "sell": 0.5, "risk": 0.5,
		"volatile": 0.6, "uncertainty": 0.6, "concern": 0.5, "worry": 0.5,

		// Finance - Crypto
		"hack": 0.9, "exploit": 0.8, "scam": 0.9, "rug": 0.9, "fraud": 0.8,
		"ban": 0.7, "regulation": 0.4, "crackdown": 0.7,

		// General
		"bad": 0.5, "terrible": 0.8, "awful": 0.8, "fail": 0.7,
		"decline": 0.6, "worsen": 0.7, "negative": 0.6, "pessimistic": 0.7,
		"crisis": 0.8, "trouble": 0.6, "problem": 0.5, "issue": 0.4,

		// Security
		"attack": 0.8, "terrorism": 0.9, "violence": 0.8, "danger": 0.7,
		"threat": 0.7, "warning": 0.6, "alert": 0.6, "unrest": 0.7,
		"protest": 0.5, "demonstration": 0.5, "conflict": 0.7, "war": 0.9,
	}
}

func buildIntensifiers() map[string]float64 {
	return map[string]float64{
		"very": 1.5, "extremely": 2.0, "incredibly": 2.0, "absolutely": 1.8,
		"really": 1.4, "quite": 1.3, "pretty": 1.2, "fairly": 1.1,
		"slightly": 0.7, "somewhat": 0.8, "barely": 0.5,
	}
}

func tokenize(text string) []string {
	// Simple tokenization
	re := regexp.MustCompile(`[^a-zA-Z0-9\s]`)
	text = re.ReplaceAllString(text, " ")
	return strings.Fields(strings.ToLower(text))
}

func scoreToSentiment(score float64) string {
	if score > 0.25 {
		return "positive"
	} else if score < -0.25 {
		return "negative"
	}
	return "neutral"
}

func contains(slice []string, item string) bool {
	for _, s := range slice {
		if s == item {
			return true
		}
	}
	return false
}

func clamp(value, min, max float64) float64 {
	if value < min {
		return min
	}
	if value > max {
		return max
	}
	return value
}

func abs(value float64) float64 {
	if value < 0 {
		return -value
	}
	return value
}
