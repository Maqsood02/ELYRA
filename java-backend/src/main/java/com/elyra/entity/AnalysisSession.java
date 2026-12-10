package com.elyra.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "analysis_sessions")
public class AnalysisSession {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 180)
    private String title = "Live Facial Expression Session";

    @Column(name = "session_start", nullable = false)
    private OffsetDateTime sessionStart;

    @Column(name = "session_end")
    private OffsetDateTime sessionEnd;

    @Column(name = "duration_seconds", nullable = false)
    private int durationSeconds = 0;

    @Column(name = "model_version", nullable = false, length = 64)
    private String modelVersion;

    @Column(name = "dominant_expression", length = 32)
    private String dominantExpression;

    @Column(name = "average_confidence")
    private Double averageConfidence = 0.0;

    @Column(name = "total_frames", nullable = false)
    private int totalFrames = 0;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        OffsetDateTime now = OffsetDateTime.now();
        this.createdAt = now;
        if (this.sessionStart == null) {
            this.sessionStart = now;
        }
    }

    public UUID getId() { return id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public OffsetDateTime getSessionStart() { return sessionStart; }
    public void setSessionStart(OffsetDateTime sessionStart) { this.sessionStart = sessionStart; }
    public OffsetDateTime getSessionEnd() { return sessionEnd; }
    public void setSessionEnd(OffsetDateTime sessionEnd) { this.sessionEnd = sessionEnd; }
    public int getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(int durationSeconds) { this.durationSeconds = durationSeconds; }
    public String getModelVersion() { return modelVersion; }
    public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
    public String getDominantExpression() { return dominantExpression; }
    public void setDominantExpression(String dominantExpression) { this.dominantExpression = dominantExpression; }
    public Double getAverageConfidence() { return averageConfidence; }
    public void setAverageConfidence(Double averageConfidence) { this.averageConfidence = averageConfidence; }
    public int getTotalFrames() { return totalFrames; }
    public void setTotalFrames(int totalFrames) { this.totalFrames = totalFrames; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}

