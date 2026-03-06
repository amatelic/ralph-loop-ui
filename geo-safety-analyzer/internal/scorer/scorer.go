package scorer

import (
	"github.com/user/geo-safety-analyzer/pkg/models"
)

// DangerScorer calculates danger scores from safety data
type DangerScorer struct {
	weights models.ScorerWeights
}

// New creates a new danger scorer with given weights
func New(weights models.ScorerWeights) *DangerScorer {
	return &DangerScorer{weights: weights}
}

// CalculateScore calculates overall and category danger scores (1-10 scale)
func (s *DangerScorer) CalculateScore(data *models.SafetyData) *models.ScoreResult {
	result := &models.ScoreResult{
		Categories:      make(map[string]float64),
		Recommendations: []string{},
	}

	// Calculate individual category scores
	crimeScore := s.calculateCrimeScore(data.CrimeData)
	politicalScore := s.calculatePoliticalScore(data.PoliticalData)
	healthScore := s.calculateHealthScore(data.HealthData)
	disasterScore := s.calculateDisasterScore(data.DisasterData)
	terrorismScore := s.calculateTerrorismScore(data.TerrorismData)
	infraScore := s.calculateInfrastructureScore(data.Infrastructure)

	result.Categories["crime"] = crimeScore
	result.Categories["political"] = politicalScore
	result.Categories["health"] = healthScore
	result.Categories["disaster"] = disasterScore
	result.Categories["terrorism"] = terrorismScore
	result.Categories["infrastructure"] = infraScore

	// Calculate weighted overall score
	result.Overall =
		crimeScore*s.weights.Crime +
			politicalScore*s.weights.Political +
			healthScore*s.weights.Health +
			disasterScore*s.weights.Disaster +
			terrorismScore*s.weights.Terrorism +
			infraScore*s.weights.Infrastructure

	// Determine risk level
	result.RiskLevel = s.getRiskLevel(result.Overall)

	// Calculate confidence based on data quality
	result.Confidence = s.calculateConfidence(data)

	// Calculate trend
	result.Trend = s.calculateTrend(data)

	// Generate recommendations
	result.Recommendations = s.generateRecommendations(result.Categories)

	return result
}

// calculateCrimeScore converts crime data to 1-10 danger score
func (s *DangerScorer) calculateCrimeScore(data *models.CrimeData) float64 {
	if data == nil {
		return 5.0 // Unknown - medium risk
	}

	// Safety index is 0-100 (higher = safer), invert to get danger
	// 100 safety = 1 danger (low), 0 safety = 10 danger (high)
	danger := 10 - (data.SafetyIndex / 10)

	// Adjust based on trend
	if data.Trend == "increasing" {
		danger += 0.5
	} else if data.Trend == "decreasing" {
		danger -= 0.5
	}

	return clamp(danger, 1, 10)
}

// calculatePoliticalScore converts political data to 1-10 danger score
func (s *DangerScorer) calculatePoliticalScore(data *models.PoliticalData) float64 {
	if data == nil {
		return 5.0
	}

	// Convert stability score (0-100, higher = more stable) to danger
	danger := 10 - (data.StabilityScore / 10)

	// Adjust for travel advisory
	advisoryMultipliers := map[string]float64{
		"exercise_normal":  0.7,
		"exercise_caution": 1.0,
		"reconsider":       1.5,
		"do_not_travel":    2.0,
	}

	if multiplier, ok := advisoryMultipliers[data.TravelAdvisory]; ok {
		danger *= multiplier
	}

	// Adjust for recent conflicts
	danger += float64(len(data.RecentConflicts)) * 0.5

	return clamp(danger, 1, 10)
}

// calculateHealthScore converts health data to 1-10 danger score
func (s *DangerScorer) calculateHealthScore(data *models.HealthData) float64 {
	if data == nil {
		return 5.0
	}

	// Disease risk is already 0-100
	danger := data.DiseaseRisk / 10

	// Adjust for healthcare quality (inverse)
	danger += (10 - data.HealthcareQuality/10) * 0.3

	// Adjust for active outbreaks
	danger += float64(len(data.ActiveOutbreaks)) * 0.5

	// Water safety impact
	if data.WaterSafety == "unsafe" {
		danger += 1.0
	} else if data.WaterSafety == "caution" {
		danger += 0.5
	}

	return clamp(danger, 1, 10)
}

// calculateDisasterScore converts disaster data to 1-10 danger score
func (s *DangerScorer) calculateDisasterScore(data *models.DisasterData) float64 {
	if data == nil {
		return 5.0
	}

	// Average of all risk factors
	danger := (data.EarthquakeRisk + data.FloodRisk + data.HurricaneRisk +
		data.WildfireRisk + data.ClimateRisk) / 50.0

	// Adjust for recent disasters
	danger += float64(len(data.RecentDisasters)) * 0.3

	return clamp(danger, 1, 10)
}

// calculateTerrorismScore converts terrorism data to 1-10 danger score
func (s *DangerScorer) calculateTerrorismScore(data *models.TerrorismData) float64 {
	if data == nil {
		return 5.0
	}

	// Base score from threat level
	threatScores := map[string]float64{
		"low":         2.0,
		"moderate":    4.0,
		"substantial": 6.0,
		"severe":      8.0,
		"critical":    10.0,
	}

	danger := threatScores[data.ThreatLevel]
	if danger == 0 {
		danger = 5.0
	}

	// Adjust for recent incidents
	danger += float64(len(data.RecentIncidents)) * 0.5

	// Adjust for target risk
	danger += (data.TargetRisk / 100) * 2

	return clamp(danger, 1, 10)
}

// calculateInfrastructureScore converts infrastructure data to 1-10 danger score
func (s *DangerScorer) calculateInfrastructureScore(data *models.InfrastructureData) float64 {
	if data == nil {
		return 5.0
	}

	// Average safety scores (inverse to get danger)
	avgSafety := (data.RoadSafety + data.BuildingSafety +
		data.UtilityReliability + data.TransportSafety) / 4

	danger := 10 - (avgSafety / 10)

	return clamp(danger, 1, 10)
}

// getRiskLevel converts numerical score to risk level string
func (s *DangerScorer) getRiskLevel(score float64) string {
	switch {
	case score >= 1 && score < 3:
		return "low"
	case score >= 3 && score < 5:
		return "moderate"
	case score >= 5 && score < 7.5:
		return "high"
	default:
		return "extreme"
	}
}

// calculateConfidence determines data quality confidence (0-1)
func (s *DangerScorer) calculateConfidence(data *models.SafetyData) float64 {
	confidence := 0.0
	count := 0

	if data.CrimeData != nil {
		confidence += 0.9
		count++
	}
	if data.PoliticalData != nil {
		confidence += 0.9
		count++
	}
	if data.HealthData != nil {
		confidence += 0.8
		count++
	}
	if data.DisasterData != nil {
		confidence += 0.7
		count++
	}
	if data.TerrorismData != nil {
		confidence += 0.8
		count++
	}
	if data.Infrastructure != nil {
		confidence += 0.6
		count++
	}

	if count == 0 {
		return 0.1
	}

	return confidence / float64(count)
}

// calculateTrend determines if situation is improving or worsening
func (s *DangerScorer) calculateTrend(data *models.SafetyData) float64 {
	trends := []float64{}

	if data.CrimeData != nil {
		switch data.CrimeData.Trend {
		case "increasing":
			trends = append(trends, -1)
		case "decreasing":
			trends = append(trends, 1)
		default:
			trends = append(trends, 0)
		}
	}

	if len(trends) == 0 {
		return 0
	}

	// Average trend
	sum := 0.0
	for _, t := range trends {
		sum += t
	}

	return sum / float64(len(trends))
}

// generateRecommendations creates safety recommendations based on scores
func (s *DangerScorer) generateRecommendations(categories map[string]float64) []string {
	recommendations := []string{}

	// High crime recommendations
	if categories["crime"] >= 7 {
		recommendations = append(recommendations, "Avoid displaying valuable items in public")
		recommendations = append(recommendations, "Use secure transportation options")
	}

	// Political instability
	if categories["political"] >= 7 {
		recommendations = append(recommendations, "Monitor local news and government advisories")
		recommendations = append(recommendations, "Avoid political demonstrations and gatherings")
	}

	// Health risks
	if categories["health"] >= 7 {
		recommendations = append(recommendations, "Consult travel health specialist before departure")
		recommendations = append(recommendations, "Ensure comprehensive travel health insurance")
	}

	// Natural disasters
	if categories["disaster"] >= 7 {
		recommendations = append(recommendations, "Register with embassy emergency services")
		recommendations = append(recommendations, "Have emergency evacuation plan")
	}

	// Terrorism
	if categories["terrorism"] >= 7 {
		recommendations = append(recommendations, "Avoid high-profile targets and crowded areas")
		recommendations = append(recommendations, "Maintain heightened situational awareness")
	}

	// Infrastructure issues
	if categories["infrastructure"] >= 7 {
		recommendations = append(recommendations, "Use reputable transportation services only")
		recommendations = append(recommendations, "Stay in established accommodation with good reviews")
	}

	// General recommendations for high overall risk
	if len(recommendations) > 4 {
		recommendations = append([]string{"⚠️  HIGH RISK: Consider postponing non-essential travel"}, recommendations...)
	}

	if len(recommendations) == 0 {
		recommendations = append(recommendations, "✓ Standard safety precautions recommended")
		recommendations = append(recommendations, "✓ Keep copies of important documents")
	}

	return recommendations
}

// clamp ensures value is between min and max
func clamp(value, min, max float64) float64 {
	if value < min {
		return min
	}
	if value > max {
		return max
	}
	return value
}
