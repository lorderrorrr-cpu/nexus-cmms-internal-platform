# Project Requirements Document (PRD)

**Project Name:** Nexus CMMS Internal Platform

## 1. Project Overview

The Nexus CMMS (Computerized Maintenance Management System) platform is a full-stack web application designed to manage the entire lifecycle of IT and facility maintenance operations. It provides a unified experience for Administrators, Supervisors, Technicians, and Viewers to track locations, assets, work orders, checklists, and performance metrics in a self-contained, enterprise-ready system. By combining role-based access control, dynamic forms, real-time dashboards, and offline capabilities, Nexus CMMS solves the problem of disjointed maintenance processes and fragmented data spread across multiple tools.

This platform is being built to streamline preventive and corrective maintenance workflows, enforce compliance and audit trails, and give stakeholders clear visibility into service level agreements (SLAs), asset performance, and technician productivity. The key success criteria are: 1) reliable multi-role security, 2) seamless offline mobile form submission, 3) real-time analytics dashboards, and 4) automated jobcard PDF generation. Delivering these capabilities will reduce service delays, eliminate paper-based checklists, and ensure data integrity across 50,000+ locations and 500,000+ assets.

## 2. In-Scope vs. Out-of-Scope

### In-Scope (Version 1)
- User sign-up, sign-in, and Role-Based Access Control (Admin, Supervisor, Technician, Viewer)
- Master Data Management: CRUD for Locations, Assets, Categories, Users, SLA Matrix
- Dual-Track Ticketing Engine:
  - Preventive Maintenance (PM) scheduling and auto-ticket generation
  - Corrective Maintenance (CM) on-demand ticket creation
  - Ticket lifecycle state machine from Open to Closed
- Dynamic Form Builder:
  - Drag-and-drop admin interface
  - JSON-based form definitions with text, photo, GPS, and signature fields
  - Runtime form renderer for Technicians
- Jobcard PDF Generation Engine via server-side library (pdf-lib or Puppeteer)
- Analytics Dashboards (Executive, Operational, Performance) with interactive charts and data tables
- Mobile-First Progressive Web App (PWA) with service-worker caching and IndexedDB offline storage
- Comprehensive audit trail for all critical actions (creation, updates, approvals)
- Containerized deployment (Docker for PostgreSQL) and hosting on Vercel

### Out-of-Scope (Phase 1)
- Native iOS or Android mobile apps (only PWA)
- Third-party integrations (e.g., SMS/Email notifications, external APIs)
- Predictive maintenance powered by machine learning
- Multi-tenant or global deployment beyond single enterprise
- Advanced geofencing or real-time GPS tracking beyond point capture
- AI-driven form field suggestions or auto-completions

## 3. User Flow

An Administrator visits the Nexus CMMS URL, signs up with email/password, and is prompted to set up multi-factor authentication. After logging in, they land on the Executive Dashboard showing high-level KPIs: total open tickets, SLA compliance, and asset health. Using the left sidebar, the Admin navigates to Master Data Management, where they create Locations, Assets, and asset categories. They then open the Dynamic Form Builder to define a Preventive Maintenance checklist with fields for text notes, photo evidence, GPS capture, and signature.

A scheduled background job generates PM tickets according to the defined schedules. The Supervisor logs in to see a list of newly created tickets in their Operational Dashboard. They assign tickets to Technicians. A Technician accesses the PWA on a mobile device, even offline, and opens an assigned ticket. The dynamic form renders automatically; the Technician captures photos, fills text inputs, and signs. Upon reconnecting, the data syncs, and the ticket status moves to Pending Review. Finally, an Admin approves the submission, and the system triggers the Jobcard PDF Generation Engine. The completed jobcard becomes available for download or print.

## 4. Core Features

- **Authentication & RBAC**: Secure sign-up/sign-in and middleware-enforced role checks.
- **Master Data Management**: CRUD interfaces for locations, assets, categories, users, SLA Matrix.
- **Ticketing Engine**: Scheduled PM creation, on-demand CM tickets, state machine for lifecycle.
- **Dynamic Form Builder**: Admin drag-and-drop interface, JSON schema storage, runtime renderer.
- **Jobcard PDF Generation**: Server-side assembly of form data into printable PDFs.
- **Analytics Dashboards**: Executive, Operational, and Performance views with interactive charts.
- **Progressive Web App**: Offline data capture, service-worker caching, IndexedDB sync.
- **Audit Trail**: Immutable logs of every critical action with timestamps and user info.
- **Containerized Deployment**: Dockerized PostgreSQL and Next.js app, Vercel hosting.
- **Data Tables & Filtering**: Reusable data-table components with export to Excel.

## 5. Tech Stack & Tools

- **Frontend**: Next.js (App Router), React, TypeScript, Tailwind CSS
- **UI Components**: Radix UI, Shadcn UI
- **Backend**: Next.js API Routes (Node.js/TypeScript)
- **Database**: PostgreSQL (containerized with Docker)
- **ORM**: Drizzle ORM (type-safe schema definitions)
- **Authentication**: better-auth (role middleware)
- **PDF Generation**: pdf-lib or Puppeteer
- **PWA**: Service Workers, IndexedDB
- **Deployment**: Vercel for frontend and serverless APIs
- **Code Quality**: Zod for validation, ESLint, Prettier

## 6. Non-Functional Requirements

- **Performance**: API responses < 500ms under normal load; initial page load < 200ms (CDN enabled)
- **Security**: OWASP Top 10 compliance; HTTPS everywhere; RBAC enforced on all endpoints
- **Scalability**: Support up to 50k locations and 500k assets; horizontal scaling on Vercel
- **Availability**: 99.9% uptime SLA; automated health checks
- **Usability**: WCAG 2.1 AA accessibility; mobile-first responsive design
- **Compliance**: Detailed audit logs; data retention policy configurable

## 7. Constraints & Assumptions

- PostgreSQL container must run locally or in a trusted network environment
- Vercel serverless functions will handle API routes without cold start issues
- Service workers and IndexedDB are supported in target browsers (Chrome, Firefox, Safari)
- No external SMS/email provider available in Phase 1
- Admin users will configure cron-style schedules for PM jobs in the backend code or database

## 8. Known Issues & Potential Pitfalls

- **Offline Sync Conflicts**: Concurrent updates on the same ticket when offline may cause merge conflicts. _Mitigation:_ implement versioning and conflict-resolution strategies.
- **PDF Generation Performance**: Large images in forms can slow PDF assembly. _Mitigation:_ compress images client-side before upload.
- **API Rate Limits**: Vercel’s serverless concurrency limits could throttle spikes. _Mitigation:_ batch operations and optimize API calls.
- **Data Migration Complexity**: Extending the Drizzle schema requires careful migration scripts. _Mitigation:_ use versioned SQL migrations and backups.
- **PWA Storage Quotas**: Browsers impose limits on IndexedDB storage. _Mitigation:_ implement data pruning and warn users when storage is low.
- **Role Matrix Ambiguity**: Overlapping permissions may lead to unauthorized access. _Mitigation:_ define a clear permission matrix and enforce it via middleware tests.

---

This PRD provides a clear, unambiguous foundation for all subsequent technical documents, ensuring each feature, flow, and constraint is fully specified for the AI model and development teams.