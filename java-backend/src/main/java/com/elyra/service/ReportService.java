package com.elyra.service;

import com.elyra.config.ElyraProperties;
import com.elyra.dto.AnalysisDtos.ExpressionStatDto;
import com.elyra.dto.ReportDtos.*;
import com.elyra.entity.AnalysisSession;
import com.elyra.entity.ExpressionStatistic;
import com.elyra.entity.Report;
import com.elyra.entity.User;
import com.elyra.exception.ApiException;
import com.elyra.repository.ExpressionStatisticRepository;
import com.elyra.repository.ReportRepository;
import com.elyra.security.CryptoUtil;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class ReportService {
    private static final DateTimeFormatter TS_FMT = DateTimeFormatter.ISO_OFFSET_DATE_TIME;

    private final ReportRepository reportRepository;
    private final AnalysisService analysisService;
    private final ExpressionStatisticRepository statisticRepository;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final ElyraProperties properties;

    public ReportService(
        ReportRepository reportRepository,
        AnalysisService analysisService,
        ExpressionStatisticRepository statisticRepository,
        AuditService auditService,
        ObjectMapper objectMapper,
        ElyraProperties properties
    ) {
        this.reportRepository = reportRepository;
        this.analysisService = analysisService;
        this.statisticRepository = statisticRepository;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    @Transactional
    public ReportDto generateReport(UUID userId, CreateReportRequest request, String ipAddress) {
        AnalysisSession session = analysisService.getOwnedSession(userId, request.sessionId());
        List<ExpressionStatistic> stats = statisticRepository.findBySessionId(session.getId());

        List<ExpressionStatDto> statDtos = stats.stream()
            .sorted(Comparator.comparingInt(ExpressionStatistic::getOccurrenceCount).reversed())
            .map(s -> new ExpressionStatDto(s.getExpressionClass(), s.getOccurrenceCount(), s.getAverageConfidence()))
            .toList();

        List<String> observations = buildGroundedObservations(session, statDtos);
        double avgConf = session.getAverageConfidence() != null ? session.getAverageConfidence() : 0.0;

        ReportSummaryContent summary = new ReportSummaryContent(
            session.getId(),
            session.getSessionStart(),
            session.getSessionEnd(),
            session.getDurationSeconds(),
            session.getModelVersion(),
            session.getTotalFrames(),
            session.getDominantExpression(),
            avgConf,
            statDtos,
            observations
        );

        String summaryJson;
        try {
            summaryJson = objectMapper.writeValueAsString(summary);
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "SERIALIZATION_ERROR", "Failed to build report summary.");
        }

        String title = (request.title() != null && !request.title().isBlank())
            ? request.title().trim()
            : "ELYRA Session Report - " + session.getTitle();

        Report report = new Report();
        report.setUser(session.getUser());
        report.setSession(session);
        report.setTitle(title);
        report.setSummaryJson(summaryJson);
        report.setSha256Checksum(CryptoUtil.sha256Hex(summaryJson));
        report = reportRepository.save(report);

        byte[] pdfBytes = buildPdfBytes(report, summary);
        String pdfSha256 = CryptoUtil.sha256Hex(pdfBytes);
        report.setSha256Checksum(pdfSha256);

        try {
            Path storageDir = Path.of(properties.getReports().getStorageDir());
            Files.createDirectories(storageDir);
            Path outFile = storageDir.resolve(report.getId() + ".pdf");
            Files.write(outFile, pdfBytes);
            report.setReportPath(outFile.toAbsolutePath().toString());
        } catch (IOException ex) {
            // PDF export endpoint can still synthesize PDF directly from stored summaryJson
            report.setReportPath(null);
        }

        report = reportRepository.save(report);
        auditService.log(session.getUser(), "REPORT_GENERATED", ipAddress, "reportId=" + report.getId());
        return toDto(report, summary);
    }

    @Transactional(readOnly = true)
    public PagedReportsResponse listReports(UUID userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 100);
        Page<Report> resultPage = reportRepository.findByUserIdOrderByCreatedAtDesc(
            userId,
            PageRequest.of(safePage, safeSize)
        );
        List<ReportDto> dtos = resultPage.getContent().stream().map(this::toDtoFromJson).toList();
        return new PagedReportsResponse(
            dtos,
            resultPage.getNumber(),
            resultPage.getSize(),
            resultPage.getTotalElements(),
            resultPage.getTotalPages()
        );
    }

    @Transactional(readOnly = true)
    public ReportDto getReport(UUID userId, UUID reportId) {
        Report report = reportRepository.findByIdAndUserId(reportId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "REPORT_NOT_FOUND", "Report not found."));
        return toDtoFromJson(report);
    }

    @Transactional
    public ExportedPdf exportReportPdf(UUID userId, UUID reportId, String ipAddress) {
        Report report = reportRepository.findByIdAndUserId(reportId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "REPORT_NOT_FOUND", "Report not found."));

        ReportSummaryContent summary = parseSummary(report.getSummaryJson());
        byte[] pdfBytes = buildPdfBytes(report, summary);
        User user = report.getUser();
        auditService.log(user, "REPORT_EXPORTED_PDF", ipAddress, "reportId=" + reportId);
        return new ExportedPdf("elyra-report-" + reportId + ".pdf", pdfBytes, CryptoUtil.sha256Hex(pdfBytes));
    }

    private List<String> buildGroundedObservations(AnalysisSession session, List<ExpressionStatDto> stats) {
        List<String> obs = new ArrayList<>();
        if (session.getTotalFrames() == 0 || stats.isEmpty()) {
            obs.add("No analyzed expression frames were persisted for this session.");
            return obs;
        }
        obs.add(String.format(
            Locale.US,
            "Analyzed %d facial frames across %d seconds using CNN model %s.",
            session.getTotalFrames(),
            session.getDurationSeconds(),
            session.getModelVersion()
        ));
        ExpressionStatDto top = stats.get(0);
        double topShare = (top.occurrenceCount() * 100.0) / session.getTotalFrames();
        obs.add(String.format(
            Locale.US,
            "Most frequent classification was '%s' (%d frames, %.1f%% of session, mean confidence %.1f%%).",
            top.expressionClass(),
            top.occurrenceCount(),
            topShare,
            top.averageConfidence() * 100.0
        ));
        Optional<ExpressionStatDto> uncertainOpt = stats.stream()
            .filter(s -> "uncertain".equalsIgnoreCase(s.expressionClass()))
            .findFirst();
        uncertainOpt.ifPresent(u -> obs.add(String.format(
            Locale.US,
            "%d frame(s) fell below the confidence threshold and were flagged as 'uncertain'.",
            u.occurrenceCount()
        )));
        return obs;
    }

    private byte[] buildPdfBytes(Report report, ReportSummaryContent summary) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document document = new Document(PageSize.A4, 42, 42, 42, 42);
        PdfWriter.getInstance(document, out);
        document.open();

        Font brandFont = new Font(Font.HELVETICA, 18, Font.BOLD, new Color(16, 39, 25));
        Font subFont = new Font(Font.HELVETICA, 10, Font.NORMAL, new Color(82, 107, 41));
        Font sectionFont = new Font(Font.HELVETICA, 12, Font.BOLD, new Color(23, 59, 37));
        Font bodyFont = new Font(Font.HELVETICA, 10, Font.NORMAL, new Color(30, 35, 32));
        Font headerCellFont = new Font(Font.HELVETICA, 10, Font.BOLD, Color.WHITE);

        Paragraph title = new Paragraph("ELYRA - Facial Expression Analysis Report", brandFont);
        title.setSpacingAfter(4f);
        document.add(title);

        Paragraph meta = new Paragraph(
            report.getTitle() + "  |  Report ID: " + report.getId(),
            subFont
        );
        meta.setSpacingAfter(14f);
        document.add(meta);

        document.add(new Paragraph("Session Overview", sectionFont));
        PdfPTable overview = new PdfPTable(2);
        overview.setWidthPercentage(100);
        overview.setSpacingBefore(6f);
        overview.setSpacingAfter(14f);
        addKeyValueRow(overview, "Session ID", String.valueOf(summary.sessionId()), bodyFont);
        addKeyValueRow(overview, "Session Start (UTC)", summary.sessionStart() != null ? TS_FMT.format(summary.sessionStart()) : "N/A", bodyFont);
        addKeyValueRow(overview, "Session End (UTC)", summary.sessionEnd() != null ? TS_FMT.format(summary.sessionEnd()) : "Active / Unclosed", bodyFont);
        addKeyValueRow(overview, "Duration", summary.durationSeconds() + " seconds", bodyFont);
        addKeyValueRow(overview, "CNN Model Version", summary.modelVersion(), bodyFont);
        addKeyValueRow(overview, "Total Frames Analyzed", String.valueOf(summary.totalFrames()), bodyFont);
        addKeyValueRow(overview, "Dominant Expression", summary.dominantExpression() != null ? summary.dominantExpression() : "N/A", bodyFont);
        addKeyValueRow(overview, "Average Confidence", String.format(Locale.US, "%.2f%%", summary.averageConfidence() * 100.0), bodyFont);
        document.add(overview);

        document.add(new Paragraph("Expression Distribution", sectionFont));
        PdfPTable distTable = new PdfPTable(4);
        distTable.setWidthPercentage(100);
        distTable.setSpacingBefore(6f);
        distTable.setSpacingAfter(14f);
        for (String h : List.of("Expression Class", "Frames", "Share (%)", "Mean Confidence")) {
            PdfPCell cell = new PdfPCell(new Phrase(h, headerCellFont));
            cell.setBackgroundColor(new Color(23, 59, 37));
            cell.setPadding(6f);
            distTable.addCell(cell);
        }
        int total = Math.max(1, summary.totalFrames());
        if (summary.distribution().isEmpty()) {
            PdfPCell empty = new PdfPCell(new Phrase("No recorded expression frames in this session.", bodyFont));
            empty.setColspan(4);
            empty.setPadding(8f);
            distTable.addCell(empty);
        } else {
            for (ExpressionStatDto stat : summary.distribution()) {
                double share = (stat.occurrenceCount() * 100.0) / total;
                distTable.addCell(new PdfPCell(new Phrase(stat.expressionClass(), bodyFont)));
                distTable.addCell(new PdfPCell(new Phrase(String.valueOf(stat.occurrenceCount()), bodyFont)));
                distTable.addCell(new PdfPCell(new Phrase(String.format(Locale.US, "%.1f%%", share), bodyFont)));
                distTable.addCell(new PdfPCell(new Phrase(String.format(Locale.US, "%.2f%%", stat.averageConfidence() * 100.0), bodyFont)));
            }
        }
        document.add(distTable);

        document.add(new Paragraph("Factual Session Observations", sectionFont));
        for (String obs : summary.observations()) {
            Paragraph p = new Paragraph("• " + obs, bodyFont);
            p.setSpacingBefore(4f);
            document.add(p);
        }

        Paragraph footer = new Paragraph(
            "\nReport Integrity SHA-256 Fingerprint: " + report.getSha256Checksum(),
            subFont
        );
        footer.setAlignment(Element.ALIGN_LEFT);
        footer.setSpacingBefore(16f);
        document.add(footer);

        document.close();
        return out.toByteArray();
    }

    private void addKeyValueRow(PdfPTable table, String key, String value, Font font) {
        PdfPCell kCell = new PdfPCell(new Phrase(key, font));
        kCell.setBackgroundColor(new Color(240, 245, 241));
        kCell.setPadding(6f);
        PdfPCell vCell = new PdfPCell(new Phrase(value, font));
        vCell.setPadding(6f);
        table.addCell(kCell);
        table.addCell(vCell);
    }

    private ReportDto toDtoFromJson(Report report) {
        return toDto(report, parseSummary(report.getSummaryJson()));
    }

    private ReportSummaryContent parseSummary(String json) {
        try {
            return objectMapper.readValue(json, ReportSummaryContent.class);
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "REPORT_CORRUPT", "Failed to parse stored report data.");
        }
    }

    private ReportDto toDto(Report report, ReportSummaryContent summary) {
        return new ReportDto(
            report.getId(),
            report.getSession().getId(),
            report.getTitle(),
            report.getSha256Checksum(),
            summary,
            report.getCreatedAt()
        );
    }

    public record ExportedPdf(String filename, byte[] bytes, String sha256) {}
}

