import React from 'react';
import type { AppBrandId } from '../types/nexus';

interface AppBrandLogoProps {
  brand: AppBrandId | 'nexus';
  size?: number;
  className?: string;
}

/**
 * Renders the authentic supplied NEXUS logo verbatim and official-color
 * application logos as approved color exceptions in the monochrome Pitch Specular UI.
 */
export const AppBrandLogo: React.FC<AppBrandLogoProps> = ({ brand, size = 24, className = '' }) => {
  if (brand === 'nexus') {
    return (
      <img
        src="/assets/aistudio/nexus-app-icon_7db31e5c.svg"
        alt="NEXUS"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className={`object-contain shrink-0 select-none ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  switch (brand) {
    case 'vscode':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="Visual Studio Code">
          <path d="M23.7 2.5L9.8 15.2L4.2 10.9L2 12.1V19.9L4.2 21.1L9.8 16.8L23.7 29.5L29.5 26.7V5.3L23.7 2.5Z" fill="#0065A9" />
          <path d="M23.7 2.5L9.8 15.2L4.2 10.9L2 12.1L7.3 16L2 19.9L4.2 21.1L23.7 6.8V2.5Z" fill="#007ACC" />
          <path d="M23.7 29.5L29.5 26.7V5.3L23.7 2.5V29.5Z" fill="#1F9CF0" />
        </svg>
      );
    case 'github':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-label="GitHub">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'claude':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="Claude">
          <rect width="32" height="32" rx="8" fill="#D97757" />
          <path
            d="M16 7V25M7 16H25M9.6 9.6L22.4 22.4M22.4 9.6L9.6 22.4"
            stroke="#1A120E"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'intellij':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="IntelliJ IDEA">
          <defs>
            <linearGradient id="ij-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FE315D" />
              <stop offset="0.5" stopColor="#CB3996" />
              <stop offset="1" stopColor="#087CFA" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="7" fill="url(#ij-grad)" />
          <rect x="6" y="6" width="20" height="20" rx="3" fill="#0D0F12" />
          <path d="M10 10.5H13.5M11.75 10.5V16.5M10 16.5H13.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16.5 10.5H20.5M19 10.5V15C19 16.2 18 16.8 16.8 16.6" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M10 21.5H17" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'codex':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="Codex Engine">
          <rect width="32" height="32" rx="8" fill="#10A37F" />
          <circle cx="16" cy="16" r="7.5" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M13 13.5L10.5 16L13 18.5M19 13.5L21.5 16L19 18.5M17 12L15 20" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'powershell':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="PowerShell Core">
          <rect width="32" height="32" rx="8" fill="#2A65B8" />
          <path d="M9.5 11.5L15.5 16L9.5 20.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16.5 20.5H22.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'antigravity':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="Google Antigravity">
          <rect width="32" height="32" rx="8" fill="#1A1D22" />
          <path d="M16 6L24.5 24H19.8L16 15.2L12.2 24H7.5L16 6Z" fill="#4285F4" />
          <path d="M12.2 24L16 15.2L19.8 24H12.2Z" fill="#EA4335" fillOpacity="0.85" />
          <circle cx="16" cy="21" r="2.2" fill="#FBBC05" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-label="Global Profile">
          <rect width="32" height="32" rx="8" fill="#262A2E" />
          <circle cx="16" cy="16" r="7" stroke="#E5E7E9" strokeWidth="1.8" />
          <path d="M9 16H23M16 9C18 11.2 19 13.5 19 16C19 18.5 18 20.8 16 23C14 20.8 13 18.5 13 16C13 13.5 14 11.2 16 9Z" stroke="#E5E7E9" strokeWidth="1.5" />
        </svg>
      );
  }
};
