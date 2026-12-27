/**
 * CalMeet Plan Definitions & Limits — Single Source of Truth
 *
 * Defines canonical pricing, UI display metadata, feature gates, and usage limits
 * across all tiers: FREE, PRO (Teams), ORGANIZATION (Organizations), ENTERPRISE.
 */

export type PlanTier = "FREE" | "PRO" | "ORGANIZATION" | "ENTERPRISE";

export interface PlanLimits {
  id: PlanTier;
  name: string;
  tagline: string;
  maxActiveEventTypes: number;
  maxTeams: number;
  maxTeamMembersPerTeam: number;
  allowPaidBookings: boolean;
  allowCustomBranding: boolean; // Hide watermark
  allowWebhooks: boolean;
  allowRoundRobin: boolean;
  allowAuditLogs: boolean;
  analyticsRetentionDays: number;
  priceMonthlyINR: number;
  priceAnnualINR: number;
  priceMonthlyUSD: number;
  priceAnnualUSD: number;
  features: string[];
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  FREE: {
    id: "FREE",
    name: "Individuals",
    tagline: "For solo professionals, freelancers, and creators managing personal links.",
    maxActiveEventTypes: 1,
    maxTeams: 0,
    maxTeamMembersPerTeam: 1,
    allowPaidBookings: false,
    allowCustomBranding: false,
    allowWebhooks: false,
    allowRoundRobin: false,
    allowAuditLogs: false,
    analyticsRetentionDays: 30,
    priceMonthlyINR: 0,
    priceAnnualINR: 0,
    priceMonthlyUSD: 0,
    priceAnnualUSD: 0,
    features: [
      "1 Active Event Type (Unlimited Bookings)",
      "Google Calendar & Conflict Check",
      "Google Meet, Zoom & CalMeet Video",
      "AI Pre-Meeting Briefs (Standard)",
      "Embeddable Booking Widgets",
      "Standard CalMeet Watermark",
    ],
  },
  PRO: {
    id: "PRO",
    name: "Teams",
    tagline: "For startups and consultants needing paid consults, workflows, and team routing.",
    maxActiveEventTypes: 9999,
    maxTeams: 1,
    maxTeamMembersPerTeam: 15,
    allowPaidBookings: true,
    allowCustomBranding: true,
    allowWebhooks: true,
    allowRoundRobin: true,
    allowAuditLogs: false,
    analyticsRetentionDays: 365,
    priceMonthlyINR: 999,
    priceAnnualINR: 799,
    priceMonthlyUSD: 15,
    priceAnnualUSD: 12,
    features: [
      "Unlimited Event Types & Paid Consultations (Razorpay UPI/Cards)",
      "1 Team with Collective & Round-Robin Scheduling",
      "Remove CalMeet Watermark (White-label)",
      "Automated Email Workflows (SMS roadmap)",
      "Smart Routing Forms & AI Lead Scoring",
      "Advanced Analytics (Funnel & Conversion)",
      "Developer Webhooks & REST API Keys",
    ],
  },
  ORGANIZATION: {
    id: "ORGANIZATION",
    name: "Organizations",
    tagline: "For scaling companies requiring multiple departments, audit trails, and RBAC.",
    maxActiveEventTypes: 9999,
    maxTeams: 5,
    maxTeamMembersPerTeam: 50,
    allowPaidBookings: true,
    allowCustomBranding: true,
    allowWebhooks: true,
    allowRoundRobin: true,
    allowAuditLogs: true,
    analyticsRetentionDays: 730,
    priceMonthlyINR: 2399,
    priceAnnualINR: 1999,
    priceMonthlyUSD: 35,
    priceAnnualUSD: 28,
    features: [
      "Everything in Teams, plus:",
      "Up to 5 Sub-Teams & Departments",
      "Audit Logs & Security Activity Trail",
      "Role-Based Access Control (RBAC)",
      "Company Subdomain Configuration",
      "24/7 Priority Email Support",
    ],
  },
  ENTERPRISE: {
    id: "ENTERPRISE",
    name: "Enterprise",
    tagline: "For large organizations with custom SLAs, SAML SSO onboarding, and dedicated cloud.",
    maxActiveEventTypes: 9999,
    maxTeams: 9999,
    maxTeamMembersPerTeam: 9999,
    allowPaidBookings: true,
    allowCustomBranding: true,
    allowWebhooks: true,
    allowRoundRobin: true,
    allowAuditLogs: true,
    analyticsRetentionDays: 9999,
    priceMonthlyINR: 9999,
    priceAnnualINR: 7999,
    priceMonthlyUSD: 129,
    priceAnnualUSD: 99,
    features: [
      "Everything in Organizations, plus:",
      "Unlimited Teams & Seats",
      "Custom SAML SSO / SCIM Provisioning Setup",
      "99.9% Uptime Target (Custom SLA Available)",
      "HIPAA-Ready Architecture & Custom BAA",
      "Dedicated Account Manager & Slack Connect",
    ],
  },
};

export function getPlanLimits(plan: string | null | undefined): PlanLimits {
  const tier = (plan?.toUpperCase() || "FREE") as PlanTier;
  return PLAN_LIMITS[tier] || PLAN_LIMITS.FREE;
}
