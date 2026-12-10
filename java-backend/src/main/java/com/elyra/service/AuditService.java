package com.elyra.service;

import com.elyra.entity.AuditLog;
import com.elyra.entity.User;
import com.elyra.repository.AuditLogRepository;
import org.springframework.stereotype.Service;

@Service
public class AuditService {
    private final AuditLogRepository auditLogRepository;

    public AuditService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    public void log(User user, String action, String ipAddress, String metadata) {
        AuditLog entry = new AuditLog();
        entry.setUser(user);
        entry.setAction(action);
        entry.setIpAddress(ipAddress);
        entry.setMetadata(metadata);
        auditLogRepository.save(entry);
    }
}

