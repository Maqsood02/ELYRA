package com.elyra.entity;

import jakarta.persistence.*;

@Entity
@Table(
    name = "expression_statistics",
    uniqueConstraints = @UniqueConstraint(name = "uq_session_expression", columnNames = {"session_id", "expression_class"})
)
public class ExpressionStatistic {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "session_id", nullable = false)
    private AnalysisSession session;

    @Column(name = "expression_class", nullable = false, length = 32)
    private String expressionClass;

    @Column(name = "occurrence_count", nullable = false)
    private int occurrenceCount = 0;

    @Column(name = "average_confidence", nullable = false)
    private double averageConfidence = 0.0;

    public Long getId() { return id; }
    public AnalysisSession getSession() { return session; }
    public void setSession(AnalysisSession session) { this.session = session; }
    public String getExpressionClass() { return expressionClass; }
    public void setExpressionClass(String expressionClass) { this.expressionClass = expressionClass; }
    public int getOccurrenceCount() { return occurrenceCount; }
    public void setOccurrenceCount(int occurrenceCount) { this.occurrenceCount = occurrenceCount; }
    public double getAverageConfidence() { return averageConfidence; }
    public void setAverageConfidence(double averageConfidence) { this.averageConfidence = averageConfidence; }
}

