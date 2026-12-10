package com.elyra.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;

@Entity
@Table(name = "user_settings")
public class UserSettings {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "camera_preferences", nullable = false, columnDefinition = "TEXT")
    private String cameraPreferences = "{\"preferredDeviceId\":\"\",\"mirrorVideo\":true,\"inferenceIntervalMs\":450,\"confidenceThreshold\":0.45}";

    @Column(name = "privacy_preferences", nullable = false, columnDefinition = "TEXT")
    private String privacyPreferences = "{\"webcamConsentGranted\":false,\"autoSaveSessions\":true,\"storeFrameImages\":false}";

    @Column(name = "notification_preferences", nullable = false, columnDefinition = "TEXT")
    private String notificationPreferences = "{\"sessionCompleteAlert\":true,\"modelIntegrityAlert\":true}";

    @Column(nullable = false, length = 64)
    private String theme = "liquid-glass-emerald";

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    @PreUpdate
    protected void onSave() {
        this.updatedAt = OffsetDateTime.now();
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getCameraPreferences() { return cameraPreferences; }
    public void setCameraPreferences(String cameraPreferences) { this.cameraPreferences = cameraPreferences; }
    public String getPrivacyPreferences() { return privacyPreferences; }
    public void setPrivacyPreferences(String privacyPreferences) { this.privacyPreferences = privacyPreferences; }
    public String getNotificationPreferences() { return notificationPreferences; }
    public void setNotificationPreferences(String notificationPreferences) { this.notificationPreferences = notificationPreferences; }
    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}

