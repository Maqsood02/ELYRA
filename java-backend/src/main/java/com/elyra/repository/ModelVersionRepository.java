package com.elyra.repository;

import com.elyra.entity.ModelVersion;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface ModelVersionRepository extends JpaRepository<ModelVersion, Long> {
    Optional<ModelVersion> findFirstByOrderByCreatedAtDesc();
    Optional<ModelVersion> findByVersion(String version);
}

