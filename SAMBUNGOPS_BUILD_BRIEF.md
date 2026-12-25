# SambungOps
**AI service recovery, from incident to verified resolution.**  
Working name: SambungOps (sambung = connect and continue). Avoid using Pulih as a standalone brand: existing Malaysian hardware/app and repair-service uses. This is a working name, not a trademark clearance.

## Product
An AI-native after-sales operating layer for equipment vendors, distributors and authorized service networks. The vendor retains its customer relationship, warranties and technicians. SambungOps coordinates the people, parts, approvals and changing constraints until service is restored. Start with commercial refrigeration; expand via policy and adapter configuration to HVAC/property, retail POS/IT, and industrial/solar service. No unsafe repair instruction, no invented warranties or promises, no autonomous payments.

## North-star outcome
Reduce elapsed time to the first **verified qualified service commitment**, and ultimately to verified restoration, compared with a competent dispatcher using phone/WhatsApp. Zero stale, false or unauthorized commitments. Call containment is not the success metric.

## Experience
- Customer: calls the vendor's existing number, explains the incident, corrects information in normal speech, receives a clear readback of what is and is not confirmed, then gets a callback or short status link. No new account or app required.
- Technician: receives a two-way AI telephone offer or scoped job link, explicitly accepts/declines or proposes a new inspection window. Can report part uncertainty, request revised approval, attach evidence. No application requirement.
- Manager: reviews exception queue, source-linked entitlement and quotes; approves a specific revision of charge, scope and terms; sees case timeline and outstanding commitments.
- Vendor administrator: imports approved asset catalogue, installed base, warranty terms, service territory, technician qualifications and schedules; reviews interpreted policies before activation.

## Architecture
Cloudflare Workers HTTP/API and webhook boundary; D1 persistent tenant-scoped business state; R2 manuals/evidence with scoped access; Durable Objects for ordered call/session and service-case orchestration where needed. Twilio ConversationRelay or approved real-time voice adapter; model-provider interface plus deterministic commands. Keep D1 transactionally authoritative for current case and versioned approvals. External effects use durable outbox, idempotency keys and reconciliation; a successful webhook or conversation is not proof of successful dispatch. Signed webhook verification and role scoping at the boundary. A single codebase, four vertical configurations, not four nearly identical applications.

### Domain
Tenant, Customer, Site, Asset, WarrantyPolicyVersion, EntitlementDecision, ServiceCase, CaseRevision, ServicePartner, Qualification, TechnicianOffer, AppointmentCommitment, PartAvailability, QuoteRevision, Approval, WorkOrder, WorkEvidence, CustomerConfirmation, CallSession, OutboundAction, Event.

### Case lifecycle
Reported → AssetBound → Qualified → CoverageReviewed → ApprovalRequired/ReadyForDispatch → OfferPending → AcceptedInspection → Inspection/Service → WorkEvidenceReceived → CustomerConfirmed → VerifiedClosed. Uncertain and failed responses remain pending; a cancellation or new fault can reopen. Parts, approval, visit and call status are orthogonal. A corrected serial, quote or inspection scope increments revision and invalidates only dependent commitments. Do not confuse inspection with repair completion.

### Controller contract
The agent proposes a structured action with case ID and expected revision. The engine checks authenticated actor and tenant, authoritative records, policy, revision and allowed state transition. Returns precise committed/pending/rejected status. Event history includes actor, timestamp, correlation ID, evidence and previous/current revision. LLM never directly writes a final commitment.

## Milestones and independently testable acceptance
1. Before UI expansion: prove actual non-trial externally reachable Twilio phone path; confirm judge can access it and Malaysian caller-ID constraints. Do not spend or enroll credentials without separate approval. Meanwhile use clearly labelled synthetic voice events for development.
2. Implement one complete refrigeration fixture (synthetic): caller corrects serial; outdated warranty retired; first technician declines; second confirms 9pm inspection; needed part not available until tomorrow; revised charge needs manager approval; callback accurately states appointment, fee and part status. Customer sees the same state as vendor.
3. Vendor dashboard, scoped technician offer/job link and customer progress link connected to durable engine. Ensure no false success if a callback, acceptance or delivery fails.
4. Parameterize four verticals. Add one real authorized integration only if API and credentials already available; don't mock it as live. English first; test Malay/Chinese code switches and serial number readback.
5. Blind tests: twelve representative workflows (three per vertical) plus wrong serial, no answer/voicemail, duplicate event/retry, changed price, unavailable part, tenant crossing, unsafe request, withdrawn technician acceptance. Zero incorrect confirmations or charges, duplicate jobs, privacy leaks or unsafe instructions. At least ten of twelve normal cases obtain a real named commitment, or a correctly justified escalation. Verify through user-facing UI and independent state audit.
6. Compare urgent phone/WhatsApp dispatcher on 30–50 anonymized historical cases if authorized; measure median/P90 time to qualified acceptance, human minutes, handoffs, cost per case, revision correctness, reopen rate. Never imply synthetic results prove real ROI.

## Competitive claim and demonstration
ServiceTitan already handles after-hours call-to-dispatch and sends technician outbound calls/SMS; its documentation says the outbound call cannot change or cancel the assigned job. Do not claim AI dispatch itself is novel. Show the hard exception: changed availability, scope, price or part invalidates the previous commitment, and the AI obtains fresh consent from independent humans without a shared app. A case may remain unconfirmed; no optimistic guessing.

[ServiceTitan FAQ](https://help.servicetitan.com/roofing/docs/ai-voice-agent-for-basic-phones-and-phones-pro-faq)
[Twilio Coca-Cola field dispatch case](https://customers.twilio.com/en-us/coca-cola)
[Hoshizaki Malaysia service](https://www.hoshizaki-sea.com/services/malaysia/)
[Twilio competition rules](https://twilio.devpost.com/rules)
[Twilio trial limitations](https://www.twilio.com/docs/usage/trials/try-out-voice)

## Hackathon delivery
Track 1; deadline 26 Jan 2027 09:00 MYT. Public original repo with open-source license at submission, safe synthetic demo data, working judge-callable number or approved outbound call trigger, English explainer and <3 min public YouTube video. First 15 seconds: real call. Demonstrate another participant's response materially changes the case; show confirmed vs pending commitments, timeline and exception handling. Keep the broader engine portable rather than coupling its business decisions to Twilio.

This document is the build contract, not a claim that code or live telephony is implemented. No credentials, vendor data or third-party assets included.
