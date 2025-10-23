# Frontend Guidelines for Nexus CMMS Platform

This document outlines the architecture, design principles, technologies, and best practices we use to build the **Nexus CMMS** frontend. It’s written in everyday language so anyone—technical or not—can follow along.

## 1. Frontend Architecture

**Framework & Language**
- We use **Next.js (App Router)** as our core framework. It gives us file-based routing, built-in server rendering, and easy API routes all in one place.
- The entire codebase is written in **TypeScript**, which catches errors early and keeps our data models consistent end to end.

**Component-Driven Structure**
- Every piece of UI lives in its own React component under `/components`. We break these down further into:
  - `/components/ui`: basic building blocks (buttons, inputs, dialogs) based on Radix UI and Shadcn UI.
  - Feature folders (e.g., `/components/dashboard`, `/components/data-table`) for domain-specific widgets.

**Backend Integration**
- Our frontend talks to Next.js API Routes (`/app/api/*/route.ts`) using fetch or React Query. Those routes are backed by Drizzle ORM and PostgreSQL, but from the frontend side it just looks like standard REST or JSON.

How this scales, stays maintainable, and runs fast:
- **Scalable**: Adding a new page or component is as simple as creating a file in `/app` or `/components`, thanks to Next.js’ conventions.
- **Maintainable**: TypeScript plus clear folder structure means you always know where to find code and how it’s typed.
- **Performance**: Server-side rendering (SSR) and static generation (SSG) for critical pages, plus code splitting and lazy loading for non-critical parts.

## 2. Design Principles

**Usability**
- Simple, consistent layouts. A technician in the field should get to what they need in two taps or clicks.

**Accessibility**
- All UI components are built on Radix UI primitives, ensuring keyboard navigation and screen-reader support.

**Responsiveness & Mobile-First**
- We design breakpoints for mobile, tablet, and desktop. The default view is mobile, so field technicians can work offline.

**Progressive Enhancement & Offline Support**
- The app is a **Progressive Web App (PWA)** with service workers. Technicians can load and submit forms when they lose signal; data syncs automatically when they reconnect.

## 3. Styling and Theming

**Approach**
- We use **Tailwind CSS** (JIT mode) for utility-first styling. This keeps our CSS bundle small and standardized.

**Methodology**
- We follow a simplified **BEM-inspired** pattern where:
  - Utility classes handle spacing, colors, and typography.
  - Component classes (like `.btn-primary`) live in a small `globals.css` for custom tweaks.

**Visual Style**
- Overall look: **Modern flat design** with subtle glassmorphic cards for dashboards and forms.

**Color Palette**
- Primary: #1E3A8A (deep blue)
- Secondary: #6366F1 (indigo)
- Accent: #F59E0B (amber)
- Success: #10B981 (emerald)
- Error: #EF4444 (red)
- Neutral background: #F3F4F6 (light gray)

**Fonts**
- We use **Inter** across headings and body text for a clean, modern feel.

## 4. Component Structure

**Reusable vs. Feature Components**
- **UI Primitives** (`/components/ui`): Buttons, Inputs, Dialogs, Selects, etc., built on **Radix UI** and styled with Tailwind.
- **Feature Components** (`/components/data-table.tsx`, `/components/chart-area-interactive.tsx`): Combine primitives to meet business needs (e.g., master data tables, dashboards, form builder elements).

**Why Component-Based Architecture?**
- **Consistency**: A change in one primitive (e.g., the button) propagates everywhere.
- **Faster Development**: Teams can assemble complex screens from existing parts.
- **Isolated Testing**: Each component can be tested on its own.

## 5. State Management

**Local State**
- We use React’s built-in `useState` and `useReducer` for purely local UI state (e.g., toggle a menu, form inputs).

**Global & Server State**
- **React Context** for global concerns like user authentication, theme toggles, and offline queues.
- **React Query** (or SWR) for data fetching and caching from our Next.js API routes. It handles background refetching, retries, and cache hydration for offline support.

## 6. Routing and Navigation

**File-Based Routing (App Router)**
- Pages and layouts live under `/app`. For example:
  - `/app/dashboard/page.tsx` → Executive dashboard hub.
  - `/app/master-data/locations/page.tsx` → Master data listings.
  - `/app/tickets/[id]/page.tsx` → Ticket detail pages.

**Nested Layouts**
- Shared shell (header, sidebar) under `/app/layout.tsx`.
- Per-section layouts if needed (e.g., a full-screen form layout without sidebar).

**Navigation**
- We use Next.js `Link` components for client-side transitions and `useRouter` for programmatic routing.

## 7. Performance Optimization

**Code Splitting & Lazy Loading**
- Dynamic imports (`next/dynamic`) for heavy components like charts, the dynamic form builder, or PDF previews.

**Asset Optimization**
- Next.js Image component (`next/image`) for automatic resizing and lazy loading of photos.
- Tailwind’s PurgeCSS removes unused styles in production builds.

**Caching & PWA**
- Service workers cache API responses and static assets, so returning users get instant loads even on slow networks.

## 8. Testing and Quality Assurance

**Unit Testing**
- **Jest** + **React Testing Library** for component and utility function tests.

**Integration & End-to-End Testing**
- **Cypress** for critical flows: login, form submission (online/offline), ticket lifecycle.

**Linting & Formatting**
- **ESLint** (with TypeScript rules) and **Prettier** ensure consistent code style.

**Visual Regression**
- Optionally, **Chromatic** or **Storybook** to snapshot-test key components in isolation.

## 9. Conclusion and Overall Frontend Summary

The Nexus CMMS frontend is built on a solid, modern stack—Next.js, TypeScript, Tailwind CSS, and Radix/Shadcn UI—designed for scalability, maintainability, and performance. By following the design principles of usability, accessibility, and responsiveness, and by leveraging a component-driven approach with strong typing and rigorous testing, we ensure that:  

- **Technicians** can work offline with confidence.  
- **Supervisors** can assign and track work seamlessly.  
- **Managers and Executives** get real-time insights through interactive dashboards.  

These guidelines serve as a single source of truth for our frontend team, aligning every line of code with the goal of delivering a unified, self-contained, and enterprise-ready Nexus CMMS experience.