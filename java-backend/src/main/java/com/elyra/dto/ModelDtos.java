package com.elyra.dto;

import java.util.List;
import java.util.Map;

public final class ModelDtos {
    private ModelDtos() {}

    public record PublicModelStatusResponse(
        String status,
        String modelName,
        String modelVersion,
        boolean trainedWeightsLoaded,
        boolean integrityVerified,
        String sha256Checksum,
        List<Integer> inputShape,
        List<String> emotionClasses,
        String message
    ) {}

    public record PublicModelVersionResponse(
        String modelName,
        String version,
        String inputShape,
        Map<String, String> classMapping,
        String sha256Checksum
    ) {}
}

