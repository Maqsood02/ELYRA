package com.elyra.service;

import com.elyra.config.ElyraProperties;
import com.elyra.dto.AuthDtos.*;
import com.elyra.entity.*;
import com.elyra.exception.ApiException;
import com.elyra.repository.*;
import com.elyra.security.CryptoUtil;
import com.elyra.security.JwtService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.UUID;

@Service
public class AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final UserSessionRepository userSessionRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final UserSettingsRepository userSettingsRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final ElyraProperties properties;

    public AuthService(
        UserRepository userRepository,
        RoleRepository roleRepository,
        UserSessionRepository userSessionRepository,
        RefreshTokenRepository refreshTokenRepository,
        PasswordResetTokenRepository passwordResetTokenRepository,
        UserSettingsRepository userSettingsRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService,
        AuditService auditService,
        ElyraProperties properties
    ) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.userSessionRepository = userSessionRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.userSettingsRepository = userSettingsRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.properties = properties;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request, String ipAddress, String userAgent) {
        String normalizedEmail = request.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", "An account with this email already exists.");
        }

        Role userRole = roleRepository.findByRoleName("ROLE_USER")
            .orElseThrow(() -> new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "ROLE_MISSING", "Default role is not initialized."));

        User user = new User();
        user.setName(request.name().trim());
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(userRole);
        user.setActive(true);
        user = userRepository.save(user);

        UserSettings settings = new UserSettings();
        settings.setUser(user);
        userSettingsRepository.save(settings);

        auditService.log(user, "USER_REGISTERED", ipAddress, "role=" + userRole.getRoleName());
        return issueSessionAndTokens(user, UUID.randomUUID(), ipAddress, userAgent);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResponse login(LoginRequest request, String ipAddress, String userAgent) {
        String normalizedEmail = request.email().trim().toLowerCase();
        User user = userRepository.findByEmailIgnoreCase(normalizedEmail).orElse(null);

        if (user == null || !user.isActive()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid email or password.");
        }

        OffsetDateTime now = OffsetDateTime.now();
        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            auditService.log(user, "LOGIN_BLOCKED_LOCKED", ipAddress, "lockedUntil=" + user.getLockedUntil());
            throw new ApiException(
                HttpStatus.TOO_MANY_REQUESTS,
                "ACCOUNT_LOCKED",
                "Account temporarily locked due to repeated failed login attempts. Try again later."
            );
        }

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            int attempts = user.getFailedLoginAttempts() + 1;
            user.setFailedLoginAttempts(attempts);
            if (attempts >= properties.getSecurity().getMaxFailedLoginAttempts()) {
                user.setLockedUntil(now.plusSeconds(properties.getSecurity().getLockoutDurationSeconds()));
                user.setFailedLoginAttempts(0);
                auditService.log(user, "ACCOUNT_LOCKED", ipAddress, "thresholdReached=" + attempts);
            } else {
                auditService.log(user, "LOGIN_FAILED", ipAddress, "attempt=" + attempts);
            }
            userRepository.save(user);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid email or password.");
        }

        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        auditService.log(user, "LOGIN_SUCCESS", ipAddress, null);
        return issueSessionAndTokens(user, UUID.randomUUID(), ipAddress, userAgent);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResponse refresh(RefreshRequest request, String ipAddress, String userAgent) {
        String tokenHash = CryptoUtil.sha256Hex(request.refreshToken());
        RefreshToken existing = refreshTokenRepository.findByTokenHash(tokenHash)
            .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Refresh token is invalid."));

        OffsetDateTime now = OffsetDateTime.now();
        User user = existing.getUser();

        if (existing.getRevokedAt() != null) {
            // Replay / reuse detection: revoke the entire token family and user's active session
            refreshTokenRepository.revokeFamily(existing.getFamilyId(), now);
            userSessionRepository.revokeAllByUserId(user.getId(), now);
            auditService.log(user, "REFRESH_TOKEN_REUSE_DETECTED", ipAddress, "familyId=" + existing.getFamilyId());
            throw new ApiException(HttpStatus.UNAUTHORIZED, "TOKEN_REUSE_DETECTED", "Refresh token reuse detected. Session revoked.");
        }

        if (existing.getExpiresAt().isBefore(now) || existing.getSession().getRevokedAt() != null) {
            existing.setRevokedAt(now);
            refreshTokenRepository.save(existing);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "REFRESH_TOKEN_EXPIRED", "Session expired. Please sign in again.");
        }

        String rawNewRefresh = CryptoUtil.generateOpaqueToken(48);
        String newRefreshHash = CryptoUtil.sha256Hex(rawNewRefresh);

        existing.setRevokedAt(now);
        existing.setReplacedByHash(newRefreshHash);
        refreshTokenRepository.save(existing);

        RefreshToken rotated = new RefreshToken();
        rotated.setUser(user);
        rotated.setSession(existing.getSession());
        rotated.setTokenHash(newRefreshHash);
        rotated.setFamilyId(existing.getFamilyId());
        rotated.setExpiresAt(now.plusSeconds(properties.getSecurity().getRefreshTokenTtlSeconds()));
        refreshTokenRepository.save(rotated);

        String accessToken = jwtService.generateAccessToken(
            user.getId(),
            user.getEmail(),
            user.getRole().getRoleName(),
            existing.getSession().getId()
        );

        auditService.log(user, "TOKEN_REFRESHED", ipAddress, "sessionId=" + existing.getSession().getId());
        return new AuthResponse(
            accessToken,
            rawNewRefresh,
            "Bearer",
            jwtService.getAccessTtlSeconds(),
            toSummary(user)
        );
    }

    @Transactional
    public void logout(UUID userId, UUID sessionId, String rawRefreshToken, String ipAddress) {
        OffsetDateTime now = OffsetDateTime.now();
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            String hash = CryptoUtil.sha256Hex(rawRefreshToken);
            refreshTokenRepository.findByTokenHash(hash).ifPresent(token -> {
                refreshTokenRepository.revokeFamily(token.getFamilyId(), now);
                if (token.getSession().getRevokedAt() == null) {
                    token.getSession().setRevokedAt(now);
                    userSessionRepository.save(token.getSession());
                }
            });
        }
        if (sessionId != null) {
            userSessionRepository.findById(sessionId).ifPresent(session -> {
                if (session.getRevokedAt() == null) {
                    session.setRevokedAt(now);
                    userSessionRepository.save(session);
                }
                refreshTokenRepository.revokeAllBySessionId(session.getId(), now);
            });
        }
        if (userId != null) {
            userRepository.findById(userId).ifPresent(user -> auditService.log(user, "LOGOUT", ipAddress, null));
        }
    }

    @Transactional
    public String requestPasswordReset(ForgotPasswordRequest request, String ipAddress) {
        String email = request.email().trim().toLowerCase();
        userRepository.findByEmailIgnoreCase(email).ifPresent(user -> {
            String rawToken = CryptoUtil.generateOpaqueToken(32);
            PasswordResetToken reset = new PasswordResetToken();
            reset.setUser(user);
            reset.setTokenHash(CryptoUtil.sha256Hex(rawToken));
            reset.setExpiresAt(OffsetDateTime.now().plusSeconds(properties.getSecurity().getPasswordResetTtlSeconds()));
            passwordResetTokenRepository.save(reset);
            auditService.log(user, "PASSWORD_RESET_REQUESTED", ipAddress, null);
            // In production, deliver via transactional SMTP mailer; never expose raw token in HTTP response.
            log.info("Password reset token generated for user={} (expires in {}s)", user.getId(), properties.getSecurity().getPasswordResetTtlSeconds());
        });
        return "If an account with that email exists, password reset instructions have been issued.";
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request, String ipAddress) {
        String hash = CryptoUtil.sha256Hex(request.token().trim());
        PasswordResetToken resetToken = passwordResetTokenRepository.findByTokenHash(hash)
            .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESET_TOKEN", "Password reset token is invalid or expired."));

        OffsetDateTime now = OffsetDateTime.now();
        if (resetToken.getUsedAt() != null || resetToken.getExpiresAt().isBefore(now)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESET_TOKEN", "Password reset token is invalid or expired.");
        }

        User user = resetToken.getUser();
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        resetToken.setUsedAt(now);
        passwordResetTokenRepository.save(resetToken);

        // Invalidate all existing sessions and refresh tokens upon password reset
        refreshTokenRepository.revokeAllByUserId(user.getId(), now);
        userSessionRepository.revokeAllByUserId(user.getId(), now);
        auditService.log(user, "PASSWORD_RESET_COMPLETED", ipAddress, null);
    }

    private AuthResponse issueSessionAndTokens(User user, UUID familyId, String ipAddress, String userAgent) {
        OffsetDateTime now = OffsetDateTime.now();
        OffsetDateTime refreshExpiry = now.plusSeconds(properties.getSecurity().getRefreshTokenTtlSeconds());

        UserSession session = new UserSession();
        session.setUser(user);
        session.setIpAddress(ipAddress);
        session.setUserAgent(userAgent != null ? userAgent.substring(0, Math.min(userAgent.length(), 500)) : null);
        session.setExpiresAt(refreshExpiry);
        session = userSessionRepository.save(session);

        String rawRefreshToken = CryptoUtil.generateOpaqueToken(48);
        RefreshToken refreshToken = new RefreshToken();
        refreshToken.setUser(user);
        refreshToken.setSession(session);
        refreshToken.setTokenHash(CryptoUtil.sha256Hex(rawRefreshToken));
        refreshToken.setFamilyId(familyId);
        refreshToken.setExpiresAt(refreshExpiry);
        refreshTokenRepository.save(refreshToken);

        String accessToken = jwtService.generateAccessToken(
            user.getId(),
            user.getEmail(),
            user.getRole().getRoleName(),
            session.getId()
        );

        return new AuthResponse(
            accessToken,
            rawRefreshToken,
            "Bearer",
            jwtService.getAccessTtlSeconds(),
            toSummary(user)
        );
    }

    public static UserSummary toSummary(User user) {
        return new UserSummary(
            user.getId(),
            user.getName(),
            user.getEmail(),
            user.getRole().getRoleName(),
            user.getCreatedAt()
        );
    }
}
