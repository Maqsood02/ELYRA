package com.elyra.security;

import com.elyra.config.ElyraProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

@Service
public class JwtService {
    private final SecretKey signingKey;
    private final long accessTtlSeconds;

    public JwtService(ElyraProperties properties) {
        String rawSecret = properties.getSecurity().getJwtSecret();
        byte[] keyBytes = rawSecret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < 32) {
            throw new IllegalStateException("ELYRA_JWT_SECRET must be at least 32 bytes.");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
        this.accessTtlSeconds = properties.getSecurity().getAccessTokenTtlSeconds();
    }

    public String generateAccessToken(UUID userId, String email, String roleName, UUID sessionId) {
        Instant now = Instant.now();
        Instant expiry = now.plusSeconds(accessTtlSeconds);
        return Jwts.builder()
            .id(UUID.randomUUID().toString())
            .subject(userId.toString())
            .claim("email", email)
            .claim("role", roleName)
            .claim("sid", sessionId.toString())
            .issuedAt(Date.from(now))
            .expiration(Date.from(expiry))
            .signWith(signingKey)
            .compact();
    }

    public Claims parseClaims(String token) {
        return Jwts.parser()
            .verifyWith(signingKey)
            .build()
            .parseSignedClaims(token)
            .getPayload();
    }

    public long getAccessTtlSeconds() {
        return accessTtlSeconds;
    }
}

