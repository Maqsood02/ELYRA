package com.elyra.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public final class ReportDtos {
    private ReportDtos() {}

    public record CreateReportRequest(
        @NotNull(message = "Session ID is required")
        UUID sessionId,

        @Size(max = 200)
        String title
    ) {}

    public record ReportSummaryContent(
        UUID sessionId,
        OffsetDateTime sessionStart,
        OffsetDateTime sessionEnd,
        int durationSeconds,
        String modelVersion,
        int totalFrames,
        String dominantExpression,
        double averageConfidence,
        List<AnalysisDtos.ExpressionStatDto> distribution,
        List<String> observations
    ) {}

    public record ReportDto(
        UUID id,
        UUID sessionId,
        String title,
        String sha256Checksum,
        ReportSummaryContent summary,
        OffsetDateTime createdAt
    ) {}

    public record PagedReportsResponse(
        List<ReportDto> content,
        int page,
        int size,
        long totalElements,
        int totalPages
    ) {}
}

