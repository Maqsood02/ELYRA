package com.elyra.dto;

import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class AnalysisDtos {
    private AnalysisDtos() {}

    public record CreateSessionRequest(
        @Size(max = 180)
        String title,

        @Size(max = 64)
        String modelVersion
    ) {}

    public record RecordExpressionRequest(
        @NotBlank
        @Pattern(
            regexp = "^(angry|disgust|fear|happy|neutral|sad|surprise|uncertain)$",
            message = "Expression class must match the CNN's 7 emotion labels or uncertain"
        )
        String expressionClass,

        @DecimalMin("0.0")
        @DecimalMax("1.0")
        double confidence,

        boolean uncertain,

        @NotNull
        Map<String, Double> probabilities,

        @DecimalMin("0.0")
        double inferenceLatencyMs,

        @NotBlank
        @Size(max = 64)
        String modelVersion
    ) {}

    public record CompleteSessionRequest(
        @Min(0)
        Integer durationSeconds
    ) {}

    public record ExpressionResultDto(
        Long id,
        String expressionClass,
        double confidence,
        boolean uncertain,
        Map<String, Double> probabilities,
        double inferenceLatencyMs,
        OffsetDateTime timestamp,
        String modelVersion
    ) {}

    public record ExpressionStatDto(
        String expressionClass,
        int occurrenceCount,
        double averageConfidence
    ) {}

    public record AnalysisSessionSummaryDto(
        UUID id,
        String title,
        OffsetDateTime sessionStart,
        OffsetDateTime sessionEnd,
        int durationSeconds,
        String modelVersion,
        String dominantExpression,
        double averageConfidence,
        int totalFrames,
        OffsetDateTime createdAt
    ) {}

    public record AnalysisSessionDetailDto(
        AnalysisSessionSummaryDto session,
        List<ExpressionStatDto> statistics,
        List<ExpressionResultDto> results
    ) {}

    public record PagedSessionsResponse(
        List<AnalysisSessionSummaryDto> content,
        int page,
        int size,
        long totalElements,
        int totalPages
    ) {}
}

