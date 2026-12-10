package com.elyra.service;

import com.elyra.dto.AnalysisDtos.*;
import com.elyra.entity.AnalysisSession;
import com.elyra.entity.ExpressionResult;
import com.elyra.entity.ExpressionStatistic;
import com.elyra.entity.User;
import com.elyra.exception.ApiException;
import com.elyra.repository.*;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.*;

@Service
public class AnalysisService {
    private static final String DEFAULT_MODEL_VERSION = "1.0.0-fer2013";

    private final AnalysisSessionRepository sessionRepository;
    private final ExpressionResultRepository resultRepository;
    private final ExpressionStatisticRepository statisticRepository;
    private final UserRepository userRepository;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    public AnalysisService(
        AnalysisSessionRepository sessionRepository,
        ExpressionResultRepository resultRepository,
        ExpressionStatisticRepository statisticRepository,
        UserRepository userRepository,
        AuditService auditService,
        ObjectMapper objectMapper
    ) {
        this.sessionRepository = sessionRepository;
        this.resultRepository = resultRepository;
        this.statisticRepository = statisticRepository;
        this.userRepository = userRepository;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public AnalysisSessionSummaryDto createSession(UUID userId, CreateSessionRequest request, String ipAddress) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found."));

        AnalysisSession session = new AnalysisSession();
        session.setUser(user);
        session.setTitle(
            request != null && request.title() != null && !request.title().isBlank()
                ? request.title().trim()
                : "Live Facial Expression Session"
        );
        session.setModelVersion(
            request != null && request.modelVersion() != null && !request.modelVersion().isBlank()
                ? request.modelVersion().trim()
                : DEFAULT_MODEL_VERSION
        );
        session.setSessionStart(OffsetDateTime.now());
        session = sessionRepository.save(session);

        auditService.log(user, "ANALYSIS_SESSION_CREATED", ipAddress, "sessionId=" + session.getId());
        return toSummaryDto(session);
    }

    @Transactional
    public ExpressionResultDto recordResult(UUID userId, UUID sessionId, RecordExpressionRequest request) {
        AnalysisSession session = getOwnedSession(userId, sessionId);

        String probabilitiesJson;
        try {
            probabilitiesJson = objectMapper.writeValueAsString(request.probabilities());
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PROBABILITIES", "Invalid probabilities payload.");
        }

        ExpressionResult result = new ExpressionResult();
        result.setSession(session);
        result.setExpressionClass(request.expressionClass());
        result.setConfidence(request.confidence());
        result.setUncertain(request.uncertain());
        result.setProbabilitiesJson(probabilitiesJson);
        result.setInferenceLatencyMs(request.inferenceLatencyMs());
        result.setModelVersion(request.modelVersion());
        result.setTimestamp(OffsetDateTime.now());
        result = resultRepository.save(result);

        // Update incremental statistics per expression class
        ExpressionStatistic stat = statisticRepository
            .findBySessionIdAndExpressionClass(sessionId, request.expressionClass())
            .orElseGet(() -> {
                ExpressionStatistic created = new ExpressionStatistic();
                created.setSession(session);
                created.setExpressionClass(request.expressionClass());
                created.setOccurrenceCount(0);
                created.setAverageConfidence(0.0);
                return created;
            });

        int newStatCount = stat.getOccurrenceCount() + 1;
        double updatedStatAvg = ((stat.getAverageConfidence() * stat.getOccurrenceCount()) + request.confidence()) / newStatCount;
        stat.setOccurrenceCount(newStatCount);
        stat.setAverageConfidence(updatedStatAvg);
        statisticRepository.save(stat);

        // Update session aggregates from real persisted statistics
        int prevFrames = session.getTotalFrames();
        int newFrames = prevFrames + 1;
        double prevAvg = session.getAverageConfidence() != null ? session.getAverageConfidence() : 0.0;
        double newAvg = ((prevAvg * prevFrames) + request.confidence()) / newFrames;

        List<ExpressionStatistic> allStats = statisticRepository.findBySessionId(sessionId);
        String dominant = allStats.stream()
            .filter(s -> !"uncertain".equalsIgnoreCase(s.getExpressionClass()))
            .max(Comparator.comparingInt(ExpressionStatistic::getOccurrenceCount))
            .map(ExpressionStatistic::getExpressionClass)
            .orElse(request.expressionClass());

        session.setTotalFrames(newFrames);
        session.setAverageConfidence(newAvg);
        session.setDominantExpression(dominant);
        sessionRepository.save(session);

        return toResultDto(result);
    }

    @Transactional
    public AnalysisSessionSummaryDto completeSession(UUID userId, UUID sessionId, CompleteSessionRequest request) {
        AnalysisSession session = getOwnedSession(userId, sessionId);
        OffsetDateTime end = OffsetDateTime.now();
        session.setSessionEnd(end);
        int duration = (request != null && request.durationSeconds() != null)
            ? request.durationSeconds()
            : (int) Math.max(0, Duration.between(session.getSessionStart(), end).getSeconds());
        session.setDurationSeconds(duration);
        session = sessionRepository.save(session);
        return toSummaryDto(session);
    }

    @Transactional(readOnly = true)
    public PagedSessionsResponse listSessions(UUID userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 100);
        Page<AnalysisSession> resultPage = sessionRepository.findByUserIdOrderByCreatedAtDesc(
            userId,
            PageRequest.of(safePage, safeSize)
        );
        return new PagedSessionsResponse(
            resultPage.getContent().stream().map(this::toSummaryDto).toList(),
            resultPage.getNumber(),
            resultPage.getSize(),
            resultPage.getTotalElements(),
            resultPage.getTotalPages()
        );
    }

    @Transactional(readOnly = true)
    public AnalysisSessionDetailDto getSessionDetails(UUID userId, UUID sessionId) {
        AnalysisSession session = getOwnedSession(userId, sessionId);
        List<ExpressionStatDto> stats = statisticRepository.findBySessionId(sessionId).stream()
            .map(s -> new ExpressionStatDto(s.getExpressionClass(), s.getOccurrenceCount(), s.getAverageConfidence()))
            .toList();
        List<ExpressionResultDto> results = resultRepository.findBySessionIdOrderByTimestampAsc(sessionId).stream()
            .map(this::toResultDto)
            .toList();
        return new AnalysisSessionDetailDto(toSummaryDto(session), stats, results);
    }

    @Transactional
    public void deleteSession(UUID userId, UUID sessionId, String ipAddress) {
        AnalysisSession session = getOwnedSession(userId, sessionId);
        User user = session.getUser();
        sessionRepository.delete(session);
        auditService.log(user, "ANALYSIS_SESSION_DELETED", ipAddress, "sessionId=" + sessionId);
    }

    public AnalysisSession getOwnedSession(UUID userId, UUID sessionId) {
        return sessionRepository.findByIdAndUserId(sessionId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SESSION_NOT_FOUND", "Analysis session not found."));
    }

    public AnalysisSessionSummaryDto toSummaryDto(AnalysisSession session) {
        return new AnalysisSessionSummaryDto(
            session.getId(),
            session.getTitle(),
            session.getSessionStart(),
            session.getSessionEnd(),
            session.getDurationSeconds(),
            session.getModelVersion(),
            session.getDominantExpression(),
            session.getAverageConfidence() != null ? session.getAverageConfidence() : 0.0,
            session.getTotalFrames(),
            session.getCreatedAt()
        );
    }

    private ExpressionResultDto toResultDto(ExpressionResult result) {
        Map<String, Double> probs;
        try {
            probs = objectMapper.readValue(result.getProbabilitiesJson(), new TypeReference<>() {});
        } catch (JsonProcessingException ex) {
            probs = Map.of();
        }
        return new ExpressionResultDto(
            result.getId(),
            result.getExpressionClass(),
            result.getConfidence(),
            result.isUncertain(),
            probs,
            result.getInferenceLatencyMs() != null ? result.getInferenceLatencyMs() : 0.0,
            result.getTimestamp(),
            result.getModelVersion()
        );
    }
}

