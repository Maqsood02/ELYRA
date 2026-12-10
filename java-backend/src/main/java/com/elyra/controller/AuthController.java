package com.elyra.controller;

import com.elyra.dto.AuthDtos.*;
import com.elyra.security.ElyraUserDetails;
import com.elyra.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(
        @Valid @RequestBody RegisterRequest request,
        HttpServletRequest httpRequest
    ) {
        AuthResponse response = authService.register(
            request,
            extractIp(httpRequest),
            httpRequest.getHeader("User-Agent")
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(
        @Valid @RequestBody LoginRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(authService.login(
            request,
            extractIp(httpRequest),
            httpRequest.getHeader("User-Agent")
        ));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(
        @Valid @RequestBody RefreshRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(authService.refresh(
            request,
            extractIp(httpRequest),
            httpRequest.getHeader("User-Agent")
        ));
    }

    @PostMapping("/logout")
    public ResponseEntity<MessageResponse> logout(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @RequestBody(required = false) LogoutRequest request,
        HttpServletRequest httpRequest
    ) {
        UUID userId = principal != null ? principal.getUserId() : null;
        UUID sessionId = principal != null ? principal.getCurrentSessionId() : null;
        String refreshToken = request != null ? request.refreshToken() : null;
        authService.logout(userId, sessionId, refreshToken, extractIp(httpRequest));
        return ResponseEntity.ok(new MessageResponse(true, "Logged out successfully."));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<MessageResponse> forgotPassword(
        @Valid @RequestBody ForgotPasswordRequest request,
        HttpServletRequest httpRequest
    ) {
        String msg = authService.requestPasswordReset(request, extractIp(httpRequest));
        return ResponseEntity.ok(new MessageResponse(true, msg));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<MessageResponse> resetPassword(
        @Valid @RequestBody ResetPasswordRequest request,
        HttpServletRequest httpRequest
    ) {
        authService.resetPassword(request, extractIp(httpRequest));
        return ResponseEntity.ok(new MessageResponse(true, "Password has been reset successfully."));
    }

    private String extractIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}

