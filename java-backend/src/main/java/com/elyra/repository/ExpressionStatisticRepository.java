package com.elyra.repository;

import com.elyra.entity.ExpressionStatistic;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ExpressionStatisticRepository extends JpaRepository<ExpressionStatistic, Long> {
    List<ExpressionStatistic> findBySessionId(UUID sessionId);
    Optional<ExpressionStatistic> findBySessionIdAndExpressionClass(UUID sessionId, String expressionClass);
    List<ExpressionStatistic> findBySessionUserId(UUID userId);
}

