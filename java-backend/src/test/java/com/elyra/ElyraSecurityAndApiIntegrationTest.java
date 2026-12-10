package com.elyra;

import com.elyra.entity.User;
import com.elyra.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ElyraSecurityAndApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    private JsonNode registerUser(String name, String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "name", name,
                    "email", email,
                    "password", password
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    @Test
    void argon2idHashingAndValidationEnforced() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "name", "Weak User",
                    "email", "weak@elyra.ai",
                    "password", "weak"
                ))))
            .andExpect(status().isBadRequest());

        JsonNode auth = registerUser("Aria Vance", "aria@elyra.ai", "StrongPass!2026");
        assertThat(auth.path("accessToken").asText()).isNotBlank();

        User saved = userRepository.findByEmailIgnoreCase("aria@elyra.ai").orElseThrow();
        assertThat(saved.getPasswordHash()).startsWith("$argon2id$");
    }

    @Test
    void refreshTokenRotationAndReuseDetectionRevokesSession() throws Exception {
        JsonNode auth = registerUser("Julian Reed", "julian@elyra.ai", "StrongPass!2026");
        String accessToken = auth.path("accessToken").asText();
        String refresh1 = auth.path("refreshToken").asText();

        // First rotation succeeds
        MvcResult r1 = mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refresh1))))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode rotated = objectMapper.readTree(r1.getResponse().getContentAsString());
        String refresh2 = rotated.path("refreshToken").asText();
        assertThat(refresh2).isNotEqualTo(refresh1);

        // Replaying stale refresh1 triggers reuse detection and revokes family + session
        mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refresh1))))
            .andExpect(status().isUnauthorized());

        // Subsequent attempt with refresh2 or original accessToken must now fail
        mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refresh2))))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/users/me")
                .header("Authorization", "Bearer " + accessToken))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void analysisLifecycleInsightsPdfExportAndCrossUserIsolation() throws Exception {
        JsonNode userA = registerUser("Elena Rostova", "elena@elyra.ai", "StrongPass!2026");
        JsonNode userB = registerUser("Marcus Cole", "marcus@elyra.ai", "StrongPass!2026");
        String tokenA = userA.path("accessToken").asText();
        String tokenB = userB.path("accessToken").asText();

        // Unauthenticated blocked
        mockMvc.perform(get("/api/analysis/sessions"))
            .andExpect(status().isUnauthorized());

        // User A creates session
        MvcResult createRes = mockMvc.perform(post("/api/analysis/sessions")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Morning Calibration",
                    "modelVersion", "1.0.0-fer2013"
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        String sessionId = objectMapper.readTree(createRes.getResponse().getContentAsString()).path("id").asText();

        // Record real CNN class probabilities
        mockMvc.perform(post("/api/analysis/sessions/" + sessionId + "/results")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "expressionClass", "happy",
                    "confidence", 0.89,
                    "uncertain", false,
                    "probabilities", Map.of(
                        "angry", 0.01, "disgust", 0.01, "fear", 0.02,
                        "happy", 0.89, "neutral", 0.04, "sad", 0.01, "surprise", 0.02
                    ),
                    "inferenceLatencyMs", 12.4,
                    "modelVersion", "1.0.0-fer2013"
                ))))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/analysis/sessions/" + sessionId + "/complete")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"durationSeconds\":42}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dominantExpression").value("happy"))
            .andExpect(jsonPath("$.totalFrames").value(1));

        // Cross-user isolation: User B cannot view or delete User A's session
        mockMvc.perform(get("/api/analysis/sessions/" + sessionId)
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/analysis/sessions/" + sessionId)
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());

        // Insights reflect real stored prediction
        mockMvc.perform(get("/api/insights/overview")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalSessions").value(1))
            .andExpect(jsonPath("$.totalFramesAnalyzed").value(1))
            .andExpect(jsonPath("$.dominantExpression").value("happy"));

        // Generate report & export binary PDF
        MvcResult repRes = mockMvc.perform(post("/api/reports")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "sessionId", sessionId,
                    "title", "Morning Report"
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        String reportId = objectMapper.readTree(repRes.getResponse().getContentAsString()).path("id").asText();

        MvcResult pdfRes = mockMvc.perform(get("/api/reports/" + reportId + "/export")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(header().exists("X-Report-SHA256"))
            .andExpect(content().contentType(MediaType.APPLICATION_PDF))
            .andReturn();
        String pdfHead = new String(pdfRes.getResponse().getContentAsByteArray(), 0, 4, StandardCharsets.US_ASCII);
        assertThat(pdfHead).isEqualTo("%PDF");

        // Logout invalidates session
        mockMvc.perform(post("/api/auth/logout")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", userA.path("refreshToken").asText()))))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/users/me")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isUnauthorized());
    }
}

