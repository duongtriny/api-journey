# API Journey — Project Knowledge Base

> Last reviewed: 2026-12-30  
> Repository: `api-journey` (`v1.0.0`) — Author: Tho Test aka Test With Me

## 1. Overview

**API Journey** is a lightweight Node.js + Express REST API built as a hands-on learning target for API testing (functional testing, schema validation, JWT authentication, database persistence, file upload/download, and service virtualization with Mountebank).

### Tech Stack
- **Runtime & Module System:** Node.js (ES Modules, `"type": "module"`)
- **Web Framework:** Express 4 (`express`)
- **Authentication:** `express-jwt` + `jsonwebtoken` (HS256 Bearer tokens)
- **Database:** PostgreSQL via `knex` + `pg`
- **Validation:** JSON Schema Draft-07 via `ajv` + `ajv-formats`
- **File Handling:** `express-fileupload` (50 MB limit) + Node `fs`
- **HTTP Client (Downstream Calls):** `axios`
- **Mocking / Service Virtualization:** `mountebank` (`stubs/imposters.json`)
- **API Spec:** OpenAPI 3.0.3 (`swagger.yml`)

---

## 2. Project Structure

```text
api-journey/
├── index.js                         # Express app setup, middleware, routes, server bootstrap
├── init-db.js                       # PostgreSQL table creation (customers, addresses)
├── package.json                     # Dependencies and scripts (note: has trailing comma bug)
├── swagger.yml                      # OpenAPI 3.0.3 specification (partial coverage)
├── .env                             # Local environment variables (not gitignored)
├── .gitignore                       # Git ignore rules
├── api/
│   ├── login.js                     # Mock user login & JWT issuance
│   ├── customer.js                  # Customer CRUD + membership card orchestration
│   ├── retrieve.js                  # Country endpoints (v1–v5: static, filter, pagination, api-key)
│   ├── upload.js                    # File upload and download handlers (./uploads)
│   └── schemas/
│       └── customer-schema.js       # AJV JSON Schema for customer create/update payloads
└── stubs/
    └── imposters.json               # Mountebank HTTP stubs (ports 7777 & 7778) for /api/card
```

---

## 3. Architecture & Request Flow

1. **Middleware Pipeline (`index.js`):**
   - `express.json()` and `express.urlencoded({ extended: true })`
   - `expressjwt({ secret: process.env.SECRET, algorithms: ["HS256"] })` with public route allowlist:
     - `/`
     - `/api/login`
     - `/api/v1/countries` and `/api/v1/countries/:code` (regex `/api\/v1\/countries\/.+/`)
     - `/api/v2/countries`, `/api/v3/countries`, `/api/v4/countries`, `/api/v5/countries`
   - `fileUpload({ limits: { fileSize: 50 * 1024 * 1024 } })`
2. **Startup (`index.js`):**
   - Listens on port `3000` and invokes `init()` from `init-db.js` to ensure `customers` and `addresses` tables exist.
3. **External Integrations:**
   - **PostgreSQL:** Used by `init-db.js` and `api/customer.js` (each file instantiates its own `knex` instance).
   - **Downstream Card Services (mocked via Mountebank):**
     - `REF_API_HOST` (default `http://localhost:7777`): `GET /get-card-info-by-type?type=<type>` with header `api-key: a-private-key`.
     - `CREATE_CARD_API_HOST` (default `http://localhost:7778`): `POST /card-service/build` with header `api-key: another-private-key`.

---

## 4. Environment & Running Locally

### Environment Variables (`.env`)
| Variable | Purpose | Example |
|---|---|---|
| `SECRET` | HS256 signing secret for JWT | `<hex-secret>` |
| `TIMEOUT` | JWT expiration time in seconds (parsed as integer) | `120000` |
| `DB_CONNECTION` | PostgreSQL connection string for Knex | `postgres://postgres:123456@localhost:5432/postgres` |
| `REF_API_HOST` | Base URL for card reference info service | `http://localhost:7777` |
| `CREATE_CARD_API_HOST` | Base URL for card build service | `http://localhost:7778` |

### Commands
- **Start API server:** `npm start` (runs `node index.js` on port `3000`)
- **Start Mountebank stubs:** `npx mb --configfile stubs/imposters.json` (starts HTTP imposters on ports `7777` and `7778`)
- **Tests:** Not configured (`npm test` exits with error).

---

## 5. Database Schema (`init-db.js`)

### `customers`
| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | Primary Key |
| `firstName` | `varchar(100)` | |
| `lastName` | `varchar(255)` | |
| `middleName` | `varchar(255)` | |
| `birthday` | `varchar(255)` | Validated as `^\d{2}-\d{2}-\d{4}$` at API layer |
| `phone` | `varchar(255)` | Part of composite unique `(email, phone)` |
| `email` | `varchar(255)` | Part of composite unique `(email, phone)` |
| `createdAt` | `timestamptz(3)` | |
| `updatedAt` | `timestamptz(3)` | |

Unique constraint name: `customers_email_phone_unique` on `(email, phone)`.

### `addresses`
| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | Primary Key |
| `customerId` | `uuid` | Foreign Key → `customers.id` |
| `streetNumber` | `varchar(255)` | |
| `street` | `varchar(255)` | |
| `ward` | `varchar(255)` | |
| `district` | `varchar(255)` | |
| `city` | `varchar(255)` | |
| `state` | `varchar(255)` | |
| `zip` | `varchar(255)` | |
| `country` | `varchar(255)` | |
| `createdAt` | `timestamptz(3)` | |
| `updatedAt` | `timestamptz(3)` | |

---

## 6. API Endpoints Reference

### Health & Authentication
| Method | Path | Auth | Handler | Description |
|---|---|---|---|---|
| `GET` | `/` | Public | inline (`index.js`) | Returns `"Hello World"`. |
| `POST` | `/api/login` | Public | `api/login.js` | Authenticates hardcoded users (`admin` / `staff`, password `1234567890`). Returns `{ token, timeout }` or `401`. |

### Countries (In-Memory Learning Endpoints — `api/retrieve.js`)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/countries` | Public | Returns list of 9 countries (`name`, `code`). |
| `GET` | `/api/v1/countries/:code` | Public | Finds country by exact `code` (e.g., `VN`, `US`). |
| `GET` | `/api/v2/countries` | Public | Returns 9 countries with `gdp`. |
| `GET` | `/api/v3/countries` | Public | Filters countries by `?gdp=<num>&operator=<op>` (falls back to full v2 list if omitted). |
| `GET` | `/api/v4/countries` | Public | Paginates v2 countries via `?page=<n>&size=<n>`; returns `{ page, size, total, data }` or `400`. |
| `GET` | `/api/v5/countries` | Public (optional `api-key`) | Returns `countriesWithPrivate` (includes `private` field) if header `api-key: private` is sent; otherwise returns v2 list. |

### Customers & Cards (`api/customer.js`)
All require `Authorization: Bearer <token>`.

| Method | Path | Handler | Description |
|---|---|---|---|
| `POST` | `/api/user` | `createCustomer` | Validates body with `customerSchema`, inserts customer + `addresses`, returns `200 { id, message: "Customer created" }`. Duplicate `(email, phone)` returns `400`. |
| `GET` | `/api/user/:id` | `getCustomer` | Fetches customer and associated `addresses`. Returns `404` if not found. |
| `PUT` | `/api/user/:id` | `updateCustomer` | Validates body with `customerSchema`, updates customer, replaces all rows in `addresses` for that `customerId`, returns `200 { id, message: "Customer updated" }`. |
| `DELETE` | `/api/user/:id` | `deleteCustomer` | Deletes customer's `addresses` then the `customers` row. Returns `200 { message: "Customer deleted" }`. |
| `POST` | `/api/card` | `createCard` | Expects `{ userId, type }`. Looks up customer (`404` if missing), fetches card metadata from `REF_API_HOST/get-card-info-by-type`, then calls `CREATE_CARD_API_HOST/card-service/build` and proxies its response. |

### File Upload & Download (`api/upload.js`)
All require `Authorization: Bearer <token>`.

| Method | Path | Handler | Description |
|---|---|---|---|
| `POST` | `/api/upload` | `uploadFile` | Expects multipart form field `file`. Saves to `./uploads/<filename>` and returns `{ message: "Upload successful!" }`. |
| `GET` | `/api/download/:filename` | `downloadFile` | Downloads `./uploads/<filename>` via `res.download`. |

### Customer Validation Rules (`api/schemas/customer-schema.js`)
- **Required fields:** `firstName`, `lastName`, `birthday`, `email`, `phone`
- **Optional fields:** `middleName` (1–100 chars), `addresses` (array)
- **Formats & patterns:**
  - `birthday`: `^\d{2}-\d{2}-\d{4}$`
  - `email`: JSON Schema `email` format
  - `phone`: `^\d{10,11}$`
  - Each `address` requires all 8 fields: `streetNumber` (1–10), `street`, `ward`, `district`, `city`, `state` (1–100), `zip` (`^\d{5}(?:-\d{4})?$`), `country` (`^[A-Z]{2}$`).

---

## 7. Code Review Findings

### Bugs & Functional Defects
1. **Invalid JSON in `package.json`:** Line 10 has a trailing comma after the `"test"` script, which breaks `npm` / JSON parsers.
2. **Requests hang when `addresses` is omitted (`api/customer.js`):** In both `createCustomer` and `updateCustomer`, `res.status(200).json(...)` is only executed inside `if (req.body.addresses)`. Because `addresses` is optional in `customerSchema`, omitting it causes the HTTP request to hang with no response.
3. **Upload crash & missing directory (`api/upload.js`):** `./uploads` is never created on startup (`mkdir` is imported in `index.js` and `api/upload.js` but unused). Additionally, `fs.writeFile` throws inside its async callback, bypassing the synchronous `try/catch` and crashing the process on error.
4. **Hardcoded card build stub (`stubs/imposters.json`):** Port `7778` requires an exact body match with `id: "a6129eb8-30c4-4b9b-9865-144fc5406352"` and `name: "Doe John"`, so `POST /api/card` fails against the stub for any dynamically created customer.
5. **Silent DB initialization failure (`init-db.js`):** `catch (error) {}` swallows database connection and schema creation errors.
6. **Missing `404` checks:**
   - `GET /api/v1/countries/:code` returns `200` with empty body when the code does not exist.
   - `PUT /api/user/:id` and `DELETE /api/user/:id` return `200` even if no row with `:id` exists.
7. **No transactions for multi-table writes (`api/customer.js`):** Creating, updating, or deleting a customer and its addresses runs separate queries without a DB transaction, risking partial state on failure.
8. **Unused imports:** `import { name } from 'ejs'` in `api/customer.js`; `mkdir` and `folderPath` in `index.js`; `mkdir` in `api/upload.js`.
9. **Duplicate Knex instances:** Both `init-db.js` and `api/customer.js` create separate `knex` connection pools instead of sharing a single DB module.

### Security Issues
1. **Remote Code Execution via `eval()` (`api/retrieve.js`):** `getCountriesWithFilter` executes ``eval(`${country.gdp} ${operator} ${gdp}`)`` directly on user-supplied query parameters.
2. **Path Traversal (`api/upload.js`):** `sampleFile.name` (upload) and `req.params.filename` (download) are concatenated directly into `./uploads/${...}` without `path.basename` or root-path containment checks.
3. **Secrets in repo / `.env` not gitignored:** `.env` is absent from `.gitignore`, passwords are hardcoded in `api/login.js`, and downstream `api-key` headers are hardcoded in `api/customer.js`.
4. **No JWT error-handling middleware (`index.js`):** Missing or invalid tokens trigger Express's default HTML error handler instead of returning a structured JSON `401 Unauthorized` response.

### OpenAPI (`swagger.yml`) vs Implementation Drift
- **Undocumented endpoints:** `/`, `/api/v1-v5/countries`, `/api/upload`, and `/api/download/:filename` are not in `swagger.yml`.
- **Missing security scheme:** `swagger.yml` does not declare Bearer JWT authentication for protected routes.
- **Unimplemented business rules:** `swagger.yml` states users must be at least 18 years old (`birthday`) and `phone` must be unique; the code does not check age and enforces a composite unique constraint on `(email, phone)` rather than `phone` alone.
- **Response message mismatches:** Code returns `"Customer created"` / `"Customer updated"` / `"Customer deleted"`, while `swagger.yml` specifies `"User created"` / `"User Updated"` / `"User deleted"`.
- **Missing path parameters:** `GET /api/user/{id}` and `PUT /api/user/{id}` omit the `id` parameter definition in `swagger.yml` (present only on `DELETE`).
