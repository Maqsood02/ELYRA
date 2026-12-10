package com.elyra.service;

import com.elyra.dto.UserDtos.*;
import com.elyra.entity.User;
import com.elyra.entity.UserSettings;
import com.elyra.exception.ApiException;
import com.elyra.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.UUID;

@Service
public class UserService {
    private final UserRepository userRepository;
    private final UserSettingsRepository userSettingsRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final UserSessionRepository userSessionRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public UserService(
        UserRepository userRepository,
        UserSettingsRepository userSettingsRepository,
        RefreshTokenRepository refreshTokenRepository,
        UserSessionRepository userSessionRepository,
        PasswordEncoder passwordEncoder,
        AuditService auditService
    ) {
        this.userRepository = userRepository;
        this.userSettingsRepository = userSettingsRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.userSessionRepository = userSessionRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getCurrentProfile(UUID userId) {
        User user = getUserOrThrow(userId);
        UserSettings settings = getOrInitSettings(user);
        return toProfileResponse(user, settings);
    }

    @Transactional
    public UserProfileResponse updateProfile(UUID userId, UpdateUserRequest request, String ipAddress) {
        User user = getUserOrThrow(userId);
        user.setName(request.name().trim());
        userRepository.save(user);

        UserSettings settings = getOrInitSettings(user);
        if (request.cameraPreferences() != null && !request.cameraPreferences().isBlank()) {
            settings.setCameraPreferences(request.cameraPreferences());
        }
        if (request.privacyPreferences() != null && !request.privacyPreferences().isBlank()) {
            settings.setPrivacyPreferences(request.privacyPreferences());
        }
        if (request.notificationPreferences() != null && !request.notificationPreferences().isBlank()) {
            settings.setNotificationPreferences(request.notificationPreferences());
        }
        if (request.theme() != null && !request.theme().isBlank()) {
            settings.setTheme(request.theme().trim());
        }
        userSettingsRepository.save(settings);

        auditService.log(user, "PROFILE_UPDATED", ipAddress, null);
        return toProfileResponse(user, settings);
    }

    @Transactional
    public void changePassword(UUID userId, ChangePasswordRequest request, String ipAddress) {
        User user = getUserOrThrow(userId);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CURRENT_PASSWORD", "Current password is incorrect.");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);

        OffsetDateTime now = OffsetDateTime.now();
        refreshTokenRepository.revokeAllByUserId(userId, now);
        userSessionRepository.revokeAllByUserId(userId, now);
        auditService.log(user, "PASSWORD_CHANGED", ipAddress, null);
    }

    @Transactional
    public void deleteCurrentAccount(UUID userId, String ipAddress) {
        User user = getUserOrThrow(userId);
        auditService.log(user, "ACCOUNT_DELETED", ipAddress, "email=" + user.getEmail());
        userRepository.delete(user);
    }

    private User getUserOrThrow(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User account not found."));
    }

    private UserSettings getOrInitSettings(User user) {
        return userSettingsRepository.findByUserId(user.getId())
            .orElseGet(() -> {
                UserSettings created = new UserSettings();
                created.setUser(user);
                return userSettingsRepository.save(created);
            });
    }

    private UserProfileResponse toProfileResponse(User user, UserSettings settings) {
        return new UserProfileResponse(
            user.getId(),
            user.getName(),
            user.getEmail(),
            user.getRole().getRoleName(),
            user.getCreatedAt(),
            settings.getCameraPreferences(),
            settings.getPrivacyPreferences(),
            settings.getNotificationPreferences(),
            settings.getTheme()
        );
    }
}

