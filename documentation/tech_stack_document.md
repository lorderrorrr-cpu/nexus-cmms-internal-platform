# Tech Stack Document for Nexus CMMS Platform

This document explains the technology choices behind the Nexus CMMS platform in everyday language. It covers the frontend, backend, infrastructure, integrations, security, performance, and wraps up with an overall summary.

## 1. Frontend Technologies

These are the building blocks used to create the user-facing part of the application—what your users see and interact with.

- **Next.js (App Router)**
  - Provides a full-stack framework that blends server and client code.
  - Enables fast page loads with built-in support for server-side rendering (SSR), static site generation (SSG), and API routes.
  - Simplifies routing and data fetching, ensuring a smooth user experience.

- **React & TypeScript**
  - React offers a component-based approach, letting us build reusable UI pieces (e.g., buttons, tables).
  - TypeScript adds type safety, catching errors early and making code more predictable.

- **Styling with Tailwind CSS**
  - A utility-first CSS framework that speeds up UI development.
  - Guarantees a consistent look and feel across all modules through reusable design tokens (colors, spacing, typography).

- **UI Component Libraries**
  - **Radix UI**: Provides accessible, unstyled components (dialogs, tooltips) that we can style as needed.
  - **Shadcn UI**: Builds on Radix to offer pre-designed, consistent components aligned with Tailwind.

- **Interactive Charts & Tables**
  - Custom components like `chart-area-interactive.tsx` and `data-table.tsx` serve as the foundation for dashboards and data grids.
  - These reusable pieces allow us to quickly create real-time visuals (SLA graphs, ticket maps) and advanced filtering.

- **Progressive Web App (PWA) Features**
  - Service workers and caching strategies ensure that technicians can access key screens and forms even when offline.
  - Client-side storage (like IndexedDB) buffers data until connectivity is restored.

## 2. Backend Technologies

These components work behind the scenes to store data, handle logic, and power API endpoints.

- **Next.js API Routes**
  - Act as the internal API layer for all data operations (CRU D on master data, ticket workflows, PDF generation).
  - Keep frontend and backend tightly integrated, reducing latency.

- **Authentication & Authorization**
  - **better-auth** system handles secure sign-up, sign-in, and session management.
  - Role-Based Access Control (RBAC) enforced via middleware to restrict endpoints and UI elements by user role (Admin, Supervisor, Technician, Viewer).

- **Database: PostgreSQL**
  - A reliable, open-source relational database that scales to hundreds of thousands of records.
  - Stores hierarchical data models: locations, assets, tickets, checklists, and approval workflows.

- **Drizzle ORM**
  - A modern, type-safe ORM that aligns seamlessly with TypeScript.
  - Simplifies database schema definition and querying, ensuring data integrity across the stack.

- **Data Validation: Zod**
  - Schema definitions in Zod ensure that all incoming data (from dynamic forms, APIs) is validated before hitting the database.
  - Protects against invalid or malicious inputs.

- **PDF Generation**
  - Libraries like `pdf-lib` or Puppeteer convert completed ticket data (text, images, GPS info) into printable PDF jobcards.
  - Exposed via a dedicated API endpoint for on-demand report creation.

## 3. Infrastructure and Deployment

How we host, build, and deploy the Nexus CMMS platform to ensure reliability and scalability.

- **Version Control: Git & GitHub**
  - Source code management and collaboration.
  - Pull request workflows for code reviews and quality checks.

- **Containerization with Docker**
  - Encapsulates PostgreSQL and other services in containers for consistent environments.
  - Simplifies local setup and team onboarding.

- **Hosting on Vercel**
  - Seamless integration with Next.js projects.
  - Automatic builds and global edge network delivery for low-latency access.

- **CI/CD Pipelines**
  - Automated tests, linting, and type checks run on every commit (via GitHub Actions).
  - Successful builds are automatically deployed to staging and production environments.

- **Environment Configuration**
  - Secrets and environment variables are managed securely (HTTPS, encrypted storage).
  - Multiple deployment targets (development, staging, production) keep work isolated.

## 4. Third-Party Integrations

External services that extend the core functionality and accelerate development.

- **Vercel Analytics** (optional)
  - Tracks real user performance metrics (LCP, FID) to help optimize user experience.

- **Cloud Storage (e.g., AWS S3 or Azure Blob)**
  - Stores uploaded images or large files (photo evidence for tickets).

- **Notification Services**
  - Email or SMS providers (e.g., SendGrid, Twilio) for ticket alerts, assignment notifications, and approval requests.

- **Logging & Monitoring**
  - Services like Sentry or LogRocket capture runtime errors and user sessions.
  - Provides insight into frontend errors and backend exceptions.

## 5. Security and Performance Considerations

Measures taken to protect data and keep the application responsive.

Security
- **Authentication & RBAC**: All routes and UI components verify user roles and permissions.
- **Input Validation**: Zod schemas guard APIs from invalid data.
- **HTTPS Everywhere**: Encrypted transport for all web traffic.
- **Audit Trail**: Logs every critical action (ticket creation, status changes) with user and timestamp for compliance.
- **Data Encryption**: Sensitive fields encrypted at rest and in transit.

Performance
- **Server-Side Rendering & Caching**: Next.js automatically caches pages and API responses when appropriate.
- **Tailwind JIT Compiler**: Generates only the CSS classes you use, minimizing bundle size.
- **CDN Delivery**: Vercel’s global edge network speeds up asset delivery worldwide.
- **Lazy Loading & Code Splitting**: Components and data are loaded on demand to reduce initial load time.

## 6. Conclusion and Overall Tech Stack Summary

The Nexus CMMS platform is built on a modern, type-safe, and component-driven architecture that aligns perfectly with enterprise requirements:

- **Unified Frontend & Backend**: Next.js with App Router and API routes eliminates external API latency and ensures a cohesive development experience.
- **Type Safety End-to-End**: TypeScript, Drizzle ORM, and Zod guarantee data integrity at every layer.
- **Scalable & Self-Contained**: PostgreSQL in Docker, hosted on Vercel, provides a consistent and easily deployable environment.
- **Rich UI Toolkit**: Tailwind CSS, Radix UI, and Shadcn UI enable rapid, accessible, and branded interface development.
- **Offline & Mobile-First**: PWA features ensure technicians can work in the field without interruption.
- **Robust Security & Compliance**: built-in RBAC, audit trails, and encrypted data protect your operations.

Together, these choices deliver a powerful, scalable, and secure CMMS platform that meets your goal of a unified, self-contained system for managing every aspect of IT maintenance operations.