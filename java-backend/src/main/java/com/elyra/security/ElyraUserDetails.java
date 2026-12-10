package com.elyra.security;

import com.elyra.entity.User;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public class ElyraUserDetails implements UserDetails {
    private final UUID userId;
    private final String email;
    private final String passwordHash;
    private final String roleName;
    private final boolean active;
    private UUID currentSessionId;

    public ElyraUserDetails(User user) {
        this.userId = user.getId();
        this.email = user.getEmail();
        this.passwordHash = user.getPasswordHash();
        this.roleName = user.getRole().getRoleName();
        this.active = user.isActive();
    }

    public UUID getUserId() { return userId; }
    public String getRoleName() { return roleName; }
    public UUID getCurrentSessionId() { return currentSessionId; }
    public void setCurrentSessionId(UUID currentSessionId) { this.currentSessionId = currentSessionId; }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority(roleName));
    }

    @Override
    public String getPassword() { return passwordHash; }

    @Override
    public String getUsername() { return email; }

    @Override
    public boolean isAccountNonExpired() { return true; }

    @Override
    public boolean isAccountNonLocked() { return active; }

    @Override
    public boolean isCredentialsNonExpired() { return true; }

    @Override
    public boolean isEnabled() { return active; }
}

