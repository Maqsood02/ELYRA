package com.elyra.repository;

import com.elyra.entity.AnalysisSession;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AnalysisSessionRepository extends JpaRepository<AnalysisSession, UUID> {
    Page<AnalysisSession> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);
    Optional<AnalysisSession> findByIdAndUserId(UUID id, UUID userId);
    List<AnalysisSession> findByUserIdAndCreatedAtBetweenOrderByCreatedAtAsc(UUID userId, OffsetDateTime from, OffsetDateTime to);
    List<AnalysisSession> findByUserIdOrderByCreatedAtAsc(UUID userId);
    long countByUserId(UUID userId);
}

