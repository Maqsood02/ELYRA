package com.elyra.controller;

import com.elyra.dto.ModelDtos.PublicModelStatusResponse;
import com.elyra.dto.ModelDtos.PublicModelVersionResponse;
import com.elyra.service.ModelService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/model")
public class ModelController {
    private final ModelService modelService;

    public ModelController(ModelService modelService) {
        this.modelService = modelService;
    }

    @GetMapping("/status")
    public ResponseEntity<PublicModelStatusResponse> status() {
        return ResponseEntity.ok(modelService.getModelStatus());
    }

    @GetMapping("/version")
    public ResponseEntity<PublicModelVersionResponse> version() {
        return ResponseEntity.ok(modelService.getModelVersion());
    }
}

