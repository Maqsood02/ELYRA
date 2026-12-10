package com.elyra.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConfigurationProperties(prefix = "elyra")
public class ElyraProperties {
    private Security security = new Security();
    private Ai ai = new Ai();
    private Reports reports = new Reports();

    public Security getSecurity() { return security; }
    public void setSecurity(Security security) { this.security = security; }
    public Ai getAi() { return ai; }
    public void setAi(Ai ai) { this.ai = ai; }
    public Reports getReports() { return reports; }
    public void setReports(Reports reports) { this.reports = reports; }

    public static class Security {
        private String jwtSecret;
        private long accessTokenTtlSeconds = 900;
        private long refreshTokenTtlSeconds = 604800;
        private long passwordResetTtlSeconds = 900;
        private int maxFailedLoginAttempts = 5;
        private long lockoutDurationSeconds = 900;
        private String allowedOrigins = "http://localhost:5173,http://localhost:4000";

        public String getJwtSecret() { return jwtSecret; }
        public void setJwtSecret(String jwtSecret) { this.jwtSecret = jwtSecret; }
        public long getAccessTokenTtlSeconds() { return accessTokenTtlSeconds; }
        public void setAccessTokenTtlSeconds(long accessTokenTtlSeconds) { this.accessTokenTtlSeconds = accessTokenTtlSeconds; }
        public long getRefreshTokenTtlSeconds() { return refreshTokenTtlSeconds; }
        public void setRefreshTokenTtlSeconds(long refreshTokenTtlSeconds) { this.refreshTokenTtlSeconds = refreshTokenTtlSeconds; }
        public long getPasswordResetTtlSeconds() { return passwordResetTtlSeconds; }
        public void setPasswordResetTtlSeconds(long passwordResetTtlSeconds) { this.passwordResetTtlSeconds = passwordResetTtlSeconds; }
        public int getMaxFailedLoginAttempts() { return maxFailedLoginAttempts; }
        public void setMaxFailedLoginAttempts(int maxFailedLoginAttempts) { this.maxFailedLoginAttempts = maxFailedLoginAttempts; }
        public long getLockoutDurationSeconds() { return lockoutDurationSeconds; }
        public void setLockoutDurationSeconds(long lockoutDurationSeconds) { this.lockoutDurationSeconds = lockoutDurationSeconds; }
        public String getAllowedOrigins() { return allowedOrigins; }
        public void setAllowedOrigins(String allowedOrigins) { this.allowedOrigins = allowedOrigins; }
    }

    public static class Ai {
        private String serviceUrl = "http://localhost:8001";
        private String internalServiceToken;

        public String getServiceUrl() { return serviceUrl; }
        public void setServiceUrl(String serviceUrl) { this.serviceUrl = serviceUrl; }
        public String getInternalServiceToken() { return internalServiceToken; }
        public void setInternalServiceToken(String internalServiceToken) { this.internalServiceToken = internalServiceToken; }
    }

    public static class Reports {
        private String storageDir = "./reports-storage";

        public String getStorageDir() { return storageDir; }
        public void setStorageDir(String storageDir) { this.storageDir = storageDir; }
    }
}

