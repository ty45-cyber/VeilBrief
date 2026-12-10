import type { SourceType } from "./schemas";

export interface SampleBrief {
  id: string;
  title: string;
  sourceType: SourceType;
  blurb: string;
  text: string;
}

export const SAMPLES: SampleBrief[] = [
  {
    id: "portal-redesign",
    title: "Portal redesign request",
    sourceType: "client_request",
    blurb: "Client email with a contact, a phone number and a leaked staging token.",
    text: [
      "SYNTHETIC SAMPLE - NOT REAL CLIENT DATA.",
      "Hi team, please audit our client intake form and ship an updated brief for the portal redesign.",
      "Reach Jordan Vance at jordan.vance@example.test or +1-555-019-2834 for questions.",
      "Staging token preview: sk-demo-placeholder-9988776655443322 — please do not share this outside the team.",
      "We need the scope outline this week, though no hard launch date is fixed yet.",
      "The new intake form must be accessible, load fast on mobile, and keep existing sign-ins working.",
      "Could you also propose three design directions and a budget range by Friday?",
    ].join("\n"),
  },
  {
    id: "ecommerce-launch",
    title: "E-commerce launch brief",
    sourceType: "project_brief",
    blurb: "Project brief with a payment card, a deadline and a named owner.",
    text: [
      "SYNTHETIC SAMPLE - NOT REAL CLIENT DATA.",
      "Project brief: launch the storefront MVP with product pages, cart and checkout.",
      "Priya Nair (priya.nair@example.test) owns delivery. Her backup card on file ends 4111 1111 1111 1111 for the domain renewal.",
      "Deliverables: product catalogue import, checkout flow, order confirmation emails, and analytics events.",
      "Hard deadline: launch by 2026-09-30. Marketing wants a launch announcement the same week.",
      "Please confirm the hosting budget and who approves the final design before build starts.",
    ].join("\n"),
  },
  {
    id: "discovery-notes",
    title: "Discovery call notes",
    sourceType: "meeting_notes",
    blurb: "Vague meeting notes — the analyzer should surface questions and scope risk.",
    text: [
      "SYNTHETIC SAMPLE - NOT REAL CLIENT DATA.",
      "Discovery call notes: the client wants something like the competitor site but more modern.",
      "Attendees discussed maybe adding a dashboard at some point, possibly.",
      "No budget was mentioned and nobody was assigned to own the project internally.",
      "They mentioned their current vendor is slow and they are frustrated with reporting.",
      "Next step is unclear — someone should probably write up a proposal soon.",
      "Contact: ops@northwind.example.test, phone 020 7946 0958. Internal password is in the shared vault, do not paste it here.",
    ].join("\n"),
  },
];

/** Backwards-compatible single sample (portal redesign). */
export const SYNTHETIC_SAMPLE = SAMPLES[0];
