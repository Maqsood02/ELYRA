package com.elyra.dto;

import java.util.List;

public final class InsightsDtos {
    private InsightsDtos() {}

    public record OverviewDto(
        long totalSessions,
        long totalFramesAnalyzed,
        long totalDurationSeconds,
        String dominantExpression,
        double averageConfidence,
        AnalysisDtos.AnalysisSessionSummaryDto latestSession
    ) {}

    public record DistributionItemDto(
        String expressionClass,
        long occurrenceCount,
        double percentage,
        double averageConfidence
    ) {}

    public record DistributionDto(
        long totalOccurrences,
        List<DistributionItemDto> items
    ) {}

    public record TrendPointDto(
        String date,
        long frameCount,
        double averageConfidence,
        String dominantExpression,
        long angry,
        long disgust,
        long fear,
        long happy,
        long neutral,
        long sad,
        long surprise
    ) {}

    public record TrendsDto(
        List<TrendPointDto> points,
        List<AnalysisDtos.AnalysisSessionSummaryDto> recentSessions
    ) {}
}

