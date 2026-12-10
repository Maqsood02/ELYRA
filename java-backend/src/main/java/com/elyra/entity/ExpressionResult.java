package com.elyra.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;

@Entity
@Table(name = "expression_results")
public class ExpressionResult {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "session_id", nullable = false)
    private AnalysisSession session;

    @Column(name = "expression_class", nullable = false, length = 32)
    private String expressionClass;

    @Column(nullable = false)
    private Double confidence;

    @Column(nullable = false)
    private boolean uncertain = false;

    @Column(name = "probabilities_json", nullable = false, columnDefinition = "TEXT")
    private String probabilitiesJson;

    @Column(name = "inference_latency_ms")
    private Double inferenceLatencyMs = 0.0;

    @Column(nullable = false)
    private OffsetDateTime timestamp;

    @Column(name = "model_version", nullable = false, length = 64)
    private String modelVersion;

    @PrePersist
    protected void onCreate() {
        if (this.timestamp == null) {
            this.timestamp = OffsetDateTime.now();
        }
    }

    public Long getId() { return id; }
    public AnalysisSession getSession() { return session; }
    public void setSession(AnalysisSession session) { this.session = session; }
    public String getExpressionClass() { return expressionClass; }
    public void setExpressionClass(String expressionClass) { this.expressionClass = expressionClass; }
    public Double getConfidence() { return confidence; }
    public void setConfidence(Double confidence) { this.confidence = confidence; }
    public boolean isUncertain() { return uncertain; }
    public void setUncertain(boolean uncertain) { this.uncertain = uncertain; }
    public String getProbabilitiesJson() { return probabilitiesJson; }
    public void setProbabilitiesJson(String probabilitiesJson) { this.probabilitiesJson = probabilitiesJson; }
    public Double getInferenceLatencyMs() { return inferenceLatencyMs; }
    public void setInferenceLatencyMs(Double inferenceLatencyMs) { this.inferenceLatencyMs = inferenceLatencyMs; }
    public OffsetDateTime getTimestamp() { return timestamp; }
    public void setTimestamp(OffsetDateTime timestamp) { this.timestamp = timestamp; }
    public String getModelVersion() { return modelVersion; }
    public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
}

