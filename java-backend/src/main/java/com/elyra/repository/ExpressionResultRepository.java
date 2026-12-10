package com.elyra.repository;

import com.elyra.entity.ExpressionResult;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public interface ExpressionResultRepository extends JpaRepository<ExpressionResult, Long> {
    List<ExpressionResult> findBySessionIdOrderByTimestampAsc(UUID sessionId);
    List<ExpressionResult> findBySessionUserIdOrderByTimestampAsc(UUID userId);
    List<ExpressionResult> findBySessionUserIdAndTimestampBetweenOrderByTimestampAsc(
        UUID userId, OffsetDateTime from, OffsetDateTime to
    );
}

