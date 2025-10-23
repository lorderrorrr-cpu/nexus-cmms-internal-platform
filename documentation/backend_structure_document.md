# Nexus CMMS Backend Structure Document

## 1. Backend Architecture

This section describes how the Nexus CMMS backend is organized, how it scales, and why it’s easy to maintain.

**Overall Design**

- The backend lives alongside the frontend in a single Next.js codebase, using **Next.js API Routes** to expose server-side functionality.  
- We follow a layered pattern:
  1. **API Layer**: Handles incoming HTTP requests, authentication, and maps to business logic.  
  2. **Business Logic Layer**: Implements core workflow (ticket scheduling, approvals, PDF generation).  
  3. **Data Access Layer**: Interacts with the database via **Drizzle ORM**, ensuring type safety.

**Scalability**

- Serverless functions on **Vercel** auto-scale based on demand—no manual provisioning.  
- The PostgreSQL database runs in a Docker container that can be upgraded or cloned for read replicas.  

**Maintainability**

- Everything is written in **TypeScript**, so types flow from database to API to UI.  
- A clear folder structure (`/app/api/`, `/db/schema/`, `/components/`) keeps concerns separated.  

**Performance**

- Static assets and API responses are cached on Vercel’s edge network (global CDN).  
- Drizzle ORM uses prepared statements and connection pooling to optimize database queries.  

---

## 2. Database Management

**Technology**

- Primary database: **PostgreSQL** (relational SQL database).  
- ORM: **Drizzle ORM** for type-safe schema definitions, queries, and migrations.  

**Data Organization**

- Core entities (Users, Roles, Locations, Assets, Tickets, Checklists) are stored in dedicated tables with foreign-key relationships.  
- Dynamic forms are stored as JSON definitions, enabling flexible checklist schemas.  

**Access Patterns**

- Read-heavy operations (dashboards, reports) use optimized SELECT queries and can leverage materialized views if needed.  
- Write operations (ticket creation, form submissions) run within transactions to guarantee consistency.  

**Best Practices**

- Migrations are versioned alongside code in `/db/migrations`.  
- Backups are scheduled nightly using native PostgreSQL tools (`pg_dump`).  

---

## 3. Database Schema

Below is a human-readable overview of the main tables. Following that is a sample SQL schema for PostgreSQL.

**Human-Readable Schema**

- **Users**: Stores user accounts, emails, hashed passwords, and basic profile info.  
- **Roles**: Defines possible roles (Admin, Supervisor, Technician, Viewer).  
- **UserRoles**: Maps Users to Roles (many-to-many).  
- **Locations**: Physical sites or facilities where maintenance occurs.  
- **AssetCategories**: Classification of assets (e.g., servers, UPS, AC units).  
- **Assets**: Individual equipment items, linked to a Location and Category.  
- **Tickets**: Maintenance work orders (type = PM or CM), status, assigned user, SLA info.  
- **PMSchedules**: Definitions for recurring preventive-maintenance schedules.  
- **ChecklistTemplates**: JSON definitions of form fields for each ticket type.  
- **ChecklistSubmissions**: Filled-out form data, photos, GPS coordinates, signatures.  
- **AuditLogs**: Records every critical action (who did what and when).  

**Sample PostgreSQL Schema**

```sql
-- Users and Roles
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE TABLE roles (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE user_roles (
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  role_id INT REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);

-- Master Data
CREATE TABLE locations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE asset_categories (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE assets (
  id SERIAL PRIMARY KEY,
  location_id INT REFERENCES locations(id),
  category_id INT REFERENCES asset_categories(id),
  serial_number TEXT UNIQUE,
  description TEXT,
  installed_at DATE
);

-- Ticketing
CREATE TABLE tickets (
  id SERIAL PRIMARY KEY,
  type TEXT CHECK (type IN ('PM','CM')) NOT NULL,
  asset_id INT REFERENCES assets(id),
  assigned_to INT REFERENCES users(id),
  status TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE pm_schedules (
  id SERIAL PRIMARY KEY,
  asset_id INT REFERENCES assets(id),
  interval_days INT NOT NULL,
  next_run TIMESTAMPTZ
);

-- Dynamic Forms
CREATE TABLE checklist_templates (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  definition JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE checklist_submissions (
  id SERIAL PRIMARY KEY,
  ticket_id INT REFERENCES tickets(id),
  template_id INT REFERENCES checklist_templates(id),
  responses JSONB,
  submitted_by INT REFERENCES users(id),
  submitted_at TIMESTAMPTZ DEFAULT now()
);

-- Audit Trail
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INT,
  timestamp TIMESTAMPTZ DEFAULT now(),
  details JSONB
);
```  

---

## 4. API Design and Endpoints

The backend exposes a RESTful API via Next.js API Routes. All endpoints live under `/app/api/` and use HTTP methods to indicate their purpose.

**Authentication**

- **POST** `/api/auth/signup` — Create a new user account.  
- **POST** `/api/auth/signin` — Verify credentials and return a session token.  
- **POST** `/api/auth/signout` — Invalidate the session.

**User & Role Management**

- **GET** `/api/users` — List all users (Admin only).  
- **GET** `/api/users/:id` — Fetch a single user’s profile.  
- **PUT** `/api/users/:id` — Update user details or roles.  
- **DELETE** `/api/users/:id` — Remove a user.

**Master Data (Locations, Assets, Categories)**

- **CRUD** `/api/locations`, `/api/assets`, `/api/asset-categories` — Standard create, read, update, delete operations.  

**Ticketing & Scheduling**

- **GET** `/api/tickets` — List tickets, filterable by status, type, assignee.  
- **POST** `/api/tickets` — Create a new CM ticket or a PM run.  
- **PUT** `/api/tickets/:id` — Update status or assignment.  
- **DELETE** `/api/tickets/:id` — Cancel a ticket.  
- **POST** `/api/pm-schedules` — Define or update recurring schedules.  

**Dynamic Forms**

- **GET** `/api/checklist-templates` — List form definitions.  
- **POST** `/api/checklist-templates` — Create a new form schema.  
- **GET** `/api/checklist-submissions?ticketId=123` — Fetch filled forms.  
- **POST** `/api/checklist-submissions` — Submit a filled-out form.

**Jobcard PDF Engine**

- **GET** `/api/tickets/:id/jobcard` — Generates and returns a PDF of the completed ticket.

**Analytics & Reporting**

- **GET** `/api/reports/slas` — Returns SLA compliance metrics.  
- **GET** `/api/reports/asset-failures` — Returns failure rates and trends.  
- **GET** `/api/reports/export` — Streams an Excel file based on filters.

Each endpoint is protected by middleware that checks authentication tokens and user roles before proceeding.

---

## 5. Hosting Solutions

- **Application**: Deployed on **Vercel**.  
  - Serverless functions for API Routes.  
  - Built-in global CDN for static assets and edge caching.  
  - Automatic CI/CD from GitHub pushes.

- **Database**: Runs in a **Docker** container, which can be hosted on any container-friendly service (e.g., AWS ECS, DigitalOcean).  

**Benefits**

- **Reliability**: Vercel ensures 99.99% uptime for functions and assets.  
- **Scalability**: Auto-scaling on demand with no manual server management.  
- **Cost-Effectiveness**: Pay per usage on Vercel and minimal overhead for a single Docker container.

---

## 6. Infrastructure Components

- **Load Balancing**: Handled by Vercel’s edge network, which routes requests to the nearest region.  
- **CDN**: All static assets (JS, CSS, images) are served from Vercel’s globally distributed CDN nodes.  
- **Caching**:
  - **Edge Cache**: API responses and page assets.  
  - **In-App**: Optional Redis layer (not in initial launch) for session caching or job queue states.  
- **Containerization**: PostgreSQL in Docker ensures identical dev, staging, and prod environments.  
- **CI/CD Pipeline**: GitHub & Vercel integration automatically builds, tests, and deploys on merge.

---

## 7. Security Measures

- **Authentication**: Custom, type-safe system (`better-auth`) built on JWT or encrypted sessions.  
- **Authorization**: Role-Based Access Control (RBAC) enforced via middleware on every API route.  
- **Input Validation**: All API payloads validated with a schema library (e.g., Zod) to prevent malformed data.  
- **Encryption**:
  - **In Transit**: TLS everywhere (HTTPS).  
  - **At Rest**: Rely on host’s disk encryption or managed database encryption.  
- **Rate Limiting & Throttling**: Protects critical endpoints from abuse.  
- **Audit Trail**: Every change logged in `audit_logs` for forensic and compliance needs.

---

## 8. Monitoring and Maintenance

- **Logging**: Structured logs from Next.js functions sent to Vercel’s log stream or external services (Logflare).  
- **Error Tracking**: Integrate **Sentry** to capture runtime exceptions and performance issues.  
- **Performance Metrics**: Vercel Analytics for function execution times; database query logging via Drizzle.  
- **Health Checks**: Periodic HTTP pings to a `/api/health` endpoint, alerting on failures.  
- **Backups & Migrations**:
  - Nightly `pg_dump` backups stored in an off-site location.  
  - Automated migrations run as part of the deployment pipeline.

---

## 9. Conclusion and Overall Backend Summary

The Nexus CMMS backend is a self-contained, enterprise-ready system built for reliability, scale, and security. By using Next.js API Routes, PostgreSQL, and Drizzle ORM, we achieve:  

- **Scalability**: Serverless functions and containerized databases grow with demand.  
- **Maintainability**: TypeScript and a clear folder structure reduce bugs and speed up development.  
- **Performance**: Edge caching and optimized queries deliver a fast user experience.  
- **Security**: Robust authentication, RBAC, encryption, and auditing protect critical data.  

Unique aspects include the dynamic form builder (JSON-based templates), automated jobcard PDF engine, and offline-capable PWA design—features that set Nexus apart as a modern, fully integrated CMMS solution.