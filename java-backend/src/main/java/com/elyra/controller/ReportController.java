package com.elyra.controller;

import com.elyra.dto.ReportDtos.*;
import com.elyra.security.ElyraUserDetails;
import com.elyra.service.ReportService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/reports")
@PreAuthorize("hasAnyRole('USER','ADMIN')")
public class ReportController {
    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    @PostMapping
    public ResponseEntity<ReportDto> generate(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @Valid @RequestBody CreateReportRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
            reportService.generateReport(principal.getUserId(), request, httpRequest.getRemoteAddr())
        );
    }

    @GetMapping
    public ResponseEntity<PagedReportsResponse> list(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "10") int size
    ) {
        return ResponseEntity.ok(reportService.listReports(principal.getUserId(), page, size));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ReportDto> get(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @PathVariable UUID id
    ) {
        return ResponseEntity.ok(reportService.getReport(principal.getUserId(), id));
    }

    @GetMapping("/{id}/export")
    public ResponseEntity<byte[]> exportPdf(
        @AuthenticationPrincipal ElyraUserDetails principal,
        @PathVariable UUID id,
        HttpServletRequest httpRequest
    ) {
        ReportService.ExportedPdf exported = reportService.exportReportPdf(
            principal.getUserId(),
            id,
            httpRequest.getRemoteAddr()
        );
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(ContentDisposition.attachment().filename(exported.filename()).build());
        headers.set("X-Report-SHA256", exported.sha256());
        return ResponseEntity.ok().headers(headers).body(exported.bytes());
    }
}

