package com.elyra.controller;

import com.elyra.dto.InsightsDtos.*;
import com.elyra.security.ElyraUserDetails;
import com.elyra.service.InsightsService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/insights")
@PreAuthorize("hasAnyRole('USER','ADMIN')")
public class InsightsController {
    private final InsightsService insightsService;

    public InsightsController(InsightsService insightsService) {
        this.insightsService = insightsService;
    }

    @GetMapping("/overview")
    public ResponseEntity<OverviewDto> overview(@AuthenticationPrincipal ElyraUserDetails principal) {
        return ResponseEntity.ok(insightsService.getOverview(principal.getUserId()));
    }

    @GetMapping("/distribution")
    public ResponseEntity<DistributionDto> distribution(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to
    ) {
        return ResponseEntity.ok(insightsService.getDistribution(principal.getUserId(), from, to));
    }

    @GetMapping("/trends")
    public ResponseEntity<TrendsDto> trends(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to
    ) {
        return ResponseEntity.ok(insightsService.getTrends(principal.getUserId(), from, to));
    }
}

