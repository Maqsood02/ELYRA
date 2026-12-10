package com.elyra.controller;

import com.elyra.dto.AnalysisDtos.*;
import com.elyra.dto.AuthDtos.MessageResponse;
import com.elyra.security.ElyraUserDetails;
import com.elyra.service.AnalysisService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/analysis/sessions")
@PreAuthorize("hasAnyRole('USER','ADMIN')")
public class AnalysisController {
    private final AnalysisService analysisService;

    public AnalysisController(AnalysisService analysisService) {
        this.analysisService = analysisService;
    }

    @PostMapping
    public ResponseEntity<AnalysisSessionSummaryDto> createSession(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @Valid @RequestBody(required = false) CreateSessionRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
            analysisService.createSession(principal.getUserId(), request, httpRequest.getRemoteAddr())
        );
    }

    @PostMapping("/{id}/results")
    public ResponseEntity<ExpressionResultDto> recordResult(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @PathVariable UUID id,
        @Valid @RequestBody RecordExpressionRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
            analysisService.recordResult(principal.getUserId(), id, request)
        );
    }

    @PostMapping("/{id}/complete")
    public ResponseEntity<AnalysisSessionSummaryDto> completeSession(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @PathVariable UUID id,
        @Valid @RequestBody(required = false) CompleteSessionRequest request
    ) {
        return ResponseEntity.ok(
            analysisService.completeSession(principal.getUserId(), id, request)
        );
    }

    @GetMapping
    public ResponseEntity<PagedSessionsResponse> listSessions(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "10") int size
    ) {
        return ResponseEntity.ok(analysisService.listSessions(principal.getUserId(), page, size));
    }

    @GetMapping("/{id}")
    public ResponseEntity<AnalysisSessionDetailDto> getSession(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @PathVariable UUID id
    ) {
        return ResponseEntity.ok(analysisService.getSessionDetails(principal.getUserId(), id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<MessageResponse> deleteSession(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @PathVariable UUID id,
        HttpServletRequest httpRequest
    ) {
        analysisService.deleteSession(principal.getUserId(), id, httpRequest.getRemoteAddr());
        return ResponseEntity.ok(new MessageResponse(true, "Analysis session deleted."));
    }
}

