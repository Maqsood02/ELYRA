package com.elyra.service;

import com.elyra.dto.AnalysisDtos.AnalysisSessionSummaryDto;
import com.elyra.dto.InsightsDtos.*;
import com.elyra.entity.AnalysisSession;
import com.elyra.entity.ExpressionResult;
import com.elyra.repository.AnalysisSessionRepository;
import com.elyra.repository.ExpressionResultRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class InsightsService {
    private static final List<String> CNN_EMOTIONS = List.of(
        "angry", "disgust", "fear", "happy", "neutral", "sad", "surprise"
    );

    private final AnalysisSessionRepository sessionRepository;
    private final ExpressionResultRepository resultRepository;
    private final AnalysisService analysisService;

    public InsightsService(
        AnalysisSessionRepository sessionRepository,
        ExpressionResultRepository resultRepository,
        AnalysisService analysisService
    ) {
        this.sessionRepository = sessionRepository;
        this.resultRepository = resultRepository;
        this.analysisService = analysisService;
    }

    @Transactional(readOnly = true)
    public OverviewDto getOverview(UUID userId) {
        List<AnalysisSession> sessions = sessionRepository.findByUserIdOrderByCreatedAtAsc(userId);
        if (sessions.isEmpty()) {
            return new OverviewDto(0, 0, 0, null, 0.0, null);
        }

        long totalDuration = sessions.stream().mapToLong(AnalysisSession::getDurationSeconds).sum();
        List<ExpressionResult> results = resultRepository.findBySessionUserIdOrderByTimestampAsc(userId);
        long totalFrames = results.size();

        double avgConfidence = results.isEmpty()
            ? 0.0
            : results.stream().mapToDouble(ExpressionResult::getConfidence).average().orElse(0.0);

        String dominant = results.stream()
            .filter(r -> !"uncertain".equalsIgnoreCase(r.getExpressionClass()))
            .collect(Collectors.groupingBy(ExpressionResult::getExpressionClass, Collectors.counting()))
            .entrySet().stream()
            .max(Map.Entry.comparingByValue())
            .map(Map.Entry::getKey)
            .orElse(null);

        AnalysisSession latest = sessions.get(sessions.size() - 1);
        AnalysisSessionSummaryDto latestDto = analysisService.toSummaryDto(latest);

        return new OverviewDto(
            sessions.size(),
            totalFrames,
            totalDuration,
            dominant,
            round4(avgConfidence),
            latestDto
        );
    }

    @Transactional(readOnly = true)
    public DistributionDto getDistribution(UUID userId, LocalDate fromDate, LocalDate toDate) {
        List<ExpressionResult> results = loadFilteredResults(userId, fromDate, toDate);
        long total = results.size();
        if (total == 0) {
            return new DistributionDto(0, List.of());
        }

        Map<String, List<ExpressionResult>> grouped = results.stream()
            .collect(Collectors.groupingBy(ExpressionResult::getExpressionClass));

        List<DistributionItemDto> items = new ArrayList<>();
        for (String emotion : CNN_EMOTIONS) {
            List<ExpressionResult> list = grouped.getOrDefault(emotion, List.of());
            if (!list.isEmpty()) {
                double avgConf = list.stream().mapToDouble(ExpressionResult::getConfidence).average().orElse(0.0);
                double pct = (list.size() * 100.0) / total;
                items.add(new DistributionItemDto(emotion, list.size(), round2(pct), round4(avgConf)));
            }
        }
        List<ExpressionResult> uncertainList = grouped.getOrDefault("uncertain", List.of());
        if (!uncertainList.isEmpty()) {
            double avgConf = uncertainList.stream().mapToDouble(ExpressionResult::getConfidence).average().orElse(0.0);
            double pct = (uncertainList.size() * 100.0) / total;
            items.add(new DistributionItemDto("uncertain", uncertainList.size(), round2(pct), round4(avgConf)));
        }

        items.sort(Comparator.comparingLong(DistributionItemDto::occurrenceCount).reversed());
        return new DistributionDto(total, items);
    }

    @Transactional(readOnly = true)
    public TrendsDto getTrends(UUID userId, LocalDate fromDate, LocalDate toDate) {
        List<ExpressionResult> results = loadFilteredResults(userId, fromDate, toDate);
        Map<LocalDate, List<ExpressionResult>> byDate = new TreeMap<>();
        for (ExpressionResult r : results) {
            LocalDate day = r.getTimestamp().atZoneSameInstant(ZoneOffset.UTC).toLocalDate();
            byDate.computeIfAbsent(day, k -> new ArrayList<>()).add(r);
        }

        List<TrendPointDto> points = new ArrayList<>();
        for (Map.Entry<LocalDate, List<ExpressionResult>> entry : byDate.entrySet()) {
            List<ExpressionResult> dayResults = entry.getValue();
            double avgConf = dayResults.stream().mapToDouble(ExpressionResult::getConfidence).average().orElse(0.0);
            Map<String, Long> counts = dayResults.stream()
                .collect(Collectors.groupingBy(ExpressionResult::getExpressionClass, Collectors.counting()));
            String dominant = counts.entrySet().stream()
                .filter(e -> !"uncertain".equalsIgnoreCase(e.getKey()))
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElse("uncertain");

            points.add(new TrendPointDto(
                entry.getKey().toString(),
                dayResults.size(),
                round4(avgConf),
                dominant,
                counts.getOrDefault("angry", 0L),
                counts.getOrDefault("disgust", 0L),
                counts.getOrDefault("fear", 0L),
                counts.getOrDefault("happy", 0L),
                counts.getOrDefault("neutral", 0L),
                counts.getOrDefault("sad", 0L),
                counts.getOrDefault("surprise", 0L)
            ));
        }

        List<AnalysisSession> sessions = (fromDate != null && toDate != null)
            ? sessionRepository.findByUserIdAndCreatedAtBetweenOrderByCreatedAtAsc(
                userId,
                fromDate.atStartOfDay().atOffset(ZoneOffset.UTC),
                toDate.plusDays(1).atStartOfDay().atOffset(ZoneOffset.UTC)
            )
            : sessionRepository.findByUserIdOrderByCreatedAtAsc(userId);

        List<AnalysisSessionSummaryDto> recent = sessions.stream()
            .sorted(Comparator.comparing(AnalysisSession::getCreatedAt).reversed())
            .limit(10)
            .map(analysisService::toSummaryDto)
            .toList();

        return new TrendsDto(points, recent);
    }

    private List<ExpressionResult> loadFilteredResults(UUID userId, LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null && toDate != null) {
            OffsetDateTime start = fromDate.atStartOfDay().atOffset(ZoneOffset.UTC);
            OffsetDateTime end = toDate.plusDays(1).atStartOfDay().atOffset(ZoneOffset.UTC);
            return resultRepository.findBySessionUserIdAndTimestampBetweenOrderByTimestampAsc(userId, start, end);
        }
        return resultRepository.findBySessionUserIdOrderByTimestampAsc(userId);
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }
}

