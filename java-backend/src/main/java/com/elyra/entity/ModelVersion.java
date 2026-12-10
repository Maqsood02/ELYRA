package com.elyra.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;

@Entity
@Table(name = "model_versions")
public class ModelVersion {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String version;

    @Column(name = "model_name", nullable = false, length = 120)
    private String modelName;

    @Column(name = "model_path", nullable = false, length = 255)
    private String modelPath;

    @Column(name = "sha256_checksum", length = 128)
    private String sha256Checksum;

    @Column(name = "input_shape", nullable = false, length = 32)
    private String inputShape;

    @Column(name = "class_mapping", nullable = false, columnDefinition = "TEXT")
    private String classMapping;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = OffsetDateTime.now();
    }

    public Long getId() { return id; }
    public String getVersion() { return version; }
    public String getModelName() { return modelName; }
    public String getModelPath() { return modelPath; }
    public String getSha256Checksum() { return sha256Checksum; }
    public void setSha256Checksum(String sha256Checksum) { this.sha256Checksum = sha256Checksum; }
    public String getInputShape() { return inputShape; }
    public String getClassMapping() { return classMapping; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}

