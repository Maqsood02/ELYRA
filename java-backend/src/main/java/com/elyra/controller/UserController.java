package com.elyra.controller;

import com.elyra.dto.AuthDtos.MessageResponse;
import com.elyra.dto.UserDtos.*;
import com.elyra.security.ElyraUserDetails;
import com.elyra.service.UserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users")
@PreAuthorize("hasAnyRole('USER','ADMIN')")
public class UserController {
    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping("/me")
    public ResponseEntity<UserProfileResponse> me(@AuthenticationPrincipal ElyraUserDetails principal) {
        return ResponseEntity.ok(userService.getCurrentProfile(principal.getUserId()));
    }

    @PutMapping("/me")
    public ResponseEntity<UserProfileResponse> updateMe(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @Valid @RequestBody UpdateUserRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(userService.updateProfile(
            principal.getUserId(),
            request,
            httpRequest.getRemoteAddr()
        ));
    }

    @PutMapping("/me/password")
    public ResponseEntity<MessageResponse> changePassword(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @Valid @RequestBody ChangePasswordRequest request,
        HttpServletRequest httpRequest
    ) {
        userService.changePassword(principal.getUserId(), request, httpRequest.getRemoteAddr());
        return ResponseEntity.ok(new MessageResponse(true, "Password updated and active sessions invalidated."));
    }

    @DeleteMapping("/me")
    public ResponseEntity<MessageResponse> deleteMe(
        @AuthenticationPrincipal ElyraUserDetails principal,
        HttpServletRequest httpRequest
    ) {
        userService.deleteCurrentAccount(principal.getUserId(), httpRequest.getRemoteAddr());
        return ResponseEntity.ok(new MessageResponse(true, "Account deleted successfully."));
    }
}

