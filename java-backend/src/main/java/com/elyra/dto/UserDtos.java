package com.elyra.dto;

import com.elyra.validation.StrongPassword;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.OffsetDateTime;
import java.util.UUID;

public final class UserDtos {
    private UserDtos() {}

    public record UpdateUserRequest(
        @NotBlank(message = "Name is required")
        @Size(min = 2, max = 120)
        String name,
        String cameraPreferences,
        String privacyPreferences,
        String notificationPreferences,
        @Size(max = 64)
        String theme
    ) {}

    public record ChangePasswordRequest(
        @NotBlank(message = "Current password is required")
        String currentPassword,

        @NotBlank(message = "New password is required")
        @StrongPassword
        String newPassword
    ) {}

    public record UserProfileResponse(
        UUID id,
        String name,
        String email,
        String role,
        OffsetDateTime createdAt,
        String cameraPreferences,
        String privacyPreferences,
        String notificationPreferences,
        String theme
    ) {}
}

