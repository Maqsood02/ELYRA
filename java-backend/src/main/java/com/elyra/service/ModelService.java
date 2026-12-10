package com.elyra.service;

import com.elyra.config.ElyraProperties;
import com.elyra.dto.ModelDtos.PublicModelStatusResponse;
import com.elyra.dto.ModelDtos.PublicModelVersionResponse;
import com.elyra.entity.ModelVersion;
import com.elyra.repository.ModelVersionRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

@Service
public class ModelService {
    private static final List<String> DEFAULT_CLASSES = List.of(
        "angry", "disgust", "fear", "happy", "neutral", "sad", "surprise"
    );

    private final ModelVersionRepository modelVersionRepository;
    private final ElyraProperties properties;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate;

    public ModelService(
        ModelVersionRepository modelVersionRepository,
        ElyraProperties properties,
        ObjectMapper objectMapper
    ) {
        this.modelVersionRepository = modelVersionRepository;
        this.properties = properties;
        this.objectMapper = objectMapper;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(2000);
        factory.setReadTimeout(2500);
        this.restTemplate = new RestTemplate(factory);
    }

    public PublicModelStatusResponse getModelStatus() {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("X-Internal-Service-Token", properties.getAi().getInternalServiceToken());
            ResponseEntity<JsonNode> resp = restTemplate.exchange(
                properties.getAi().getServiceUrl() + "/internal/model/status",
                HttpMethod.GET,
                new HttpEntity<>(headers),
                JsonNode.class
            );
            JsonNode body = resp.getBody();
            if (body != null) {
                return new PublicModelStatusResponse(
                    body.path("status").asText("UNKNOWN"),
                    body.path("modelName").asText("Custom_CNN_Emotion_Recognition"),
                    body.path("modelVersion").asText("1.0.0-fer2013"),
                    body.path("trainedWeightsLoaded").asBoolean(false),
                    body.path("integrityVerified").asBoolean(false),
                    body.path("sha256Checksum").isNull() ? null : body.path("sha256Checksum").asText(null),
                    List.of(48, 48, 1),
                    DEFAULT_CLASSES,
                    body.path("message").asText("")
                );
            }
        } catch (Exception ignored) {
            // Fall through to honest offline status without exposing internal URLs or paths
        }

        ModelVersion latest = modelVersionRepository.findFirstByOrderByCreatedAtDesc().orElse(null);
        return new PublicModelStatusResponse(
            "AI_SERVICE_OFFLINE",
            latest != null ? latest.getModelName() : "Custom_CNN_Emotion_Recognition",
            latest != null ? latest.getVersion() : "1.0.0-fer2013",
            false,
            false,
            latest != null ? latest.getSha256Checksum() : null,
            List.of(48, 48, 1),
            DEFAULT_CLASSES,
            "Python AI inference service is currently unreachable."
        );
    }

    public PublicModelVersionResponse getModelVersion() {
        ModelVersion latest = modelVersionRepository.findFirstByOrderByCreatedAtDesc().orElse(null);
        if (latest == null) {
            return new PublicModelVersionResponse(
                "Custom_CNN_Emotion_Recognition",
                "1.0.0-fer2013",
                "[48,48,1]",
                Map.of(
                    "0", "angry", "1", "disgust", "2", "fear",
                    "3", "happy", "4", "neutral", "5", "sad", "6", "surprise"
                ),
                null
            );
        }

        Map<String, String> mapping;
        try {
            mapping = objectMapper.readValue(latest.getClassMapping(), new TypeReference<>() {});
        } catch (Exception ex) {
            mapping = Map.of();
        }
        return new PublicModelVersionResponse(
            latest.getModelName(),
            latest.getVersion(),
            latest.getInputShape(),
            mapping,
            latest.getSha256Checksum()
        );
    }
}

