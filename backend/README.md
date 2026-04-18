# KYC Processing & Blockchain Integration System

A decentralized KYC verification backend built with **Node.js**, **Express**, **Supabase**, **IPFS (Pinata)**, and **Ethereum Smart Contracts**.

---

## 🏗️ Architecture

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│   Frontend   │────▶│  Express API │────▶│   Supabase   │
│   (React)    │     │   (Node.js)  │     │  Auth + DB   │
└─────────────┘     └──────┬───────┘     └──────────────┘
                           │
                    ┌──────┴───────┐
                    │              │
              ┌─────▼─────┐ ┌─────▼──────┐
              │   Pinata   │ │  Ethereum  │
              │   (IPFS)   │ │  Contract  │
              └───────────┘ └────────────┘
```

## 📁 Project Structure

```
Kyc_project/
├── contracts/
│   └── KYCVerification.sol      # Solidity smart contract
├── scripts/
│   └── deploy.js                # Hardhat deployment script
├── supabase/
│   └── migration.sql            # SQL schema (run in Supabase dashboard)
├── src/
│   ├── config/
│   │   ├── index.js             # Environment config
│   │   └── supabase.js          # Supabase client (admin + user)
│   ├── controllers/
│   │   ├── authController.js    # Auth (register/login via Supabase Auth)
│   │   ├── kycController.js     # KYC upload/verify/reject
│   │   └── accessController.js  # Access request/approve/deny
│   ├── middleware/
│   │   ├── auth.js              # Supabase JWT verification + role check
│   │   ├── errorHandler.js      # Global error handler
│   │   ├── upload.js            # Multer file upload
│   │   └── validators.js        # Input validation rules
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── kycRoutes.js
│   │   └── accessRoutes.js
│   ├── services/
│   │   ├── ipfsService.js       # Pinata IPFS upload
│   │   └── blockchainService.js # Smart contract interaction
│   ├── utils/
│   │   ├── logger.js            # Winston logger
│   │   ├── asyncHandler.js      # Async error wrapper
│   │   └── ApiError.js          # Custom error class
│   └── server.js                # Express entry point
├── .env                         # Environment variables
├── .gitignore
├── hardhat.config.js
└── package.json
```

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Setup Supabase
1. Go to [supabase.com](https://supabase.com) → create a project
2. Go to **SQL Editor** → paste and run `supabase/migration.sql`
3. Go to **Settings → API** → copy:
   - Project URL → `.env` → `SUPABASE_URL`
   - anon (public) key → `.env` → `SUPABASE_ANON_KEY`
   - service_role key → `.env` → `SUPABASE_SERVICE_ROLE_KEY`

### 3. Setup Pinata (IPFS)
1. Go to [pinata.cloud](https://pinata.cloud) → sign up
2. Create an API key
3. Update `.env`:
   - `PINATA_API_KEY`
   - `PINATA_SECRET_KEY`
   - `PINATA_JWT`

### 4. Compile & Deploy Smart Contract

**Local (Hardhat node):**
```bash
# Terminal 1 — start local blockchain
npm run node:local

# Terminal 2 — deploy contract
npm run deploy:local
```

**Sepolia Testnet:**
```bash
npm run deploy:sepolia
```

Copy the contract address into `.env` → `KYC_CONTRACT_ADDRESS`.

### 5. Start the Server
```bash
npm run dev
```

Server runs at `http://localhost:5000`.

---

## 📡 API Endpoints

### Authentication (Supabase Auth)
| Method | Endpoint        | Access | Description         |
|--------|----------------|--------|---------------------|
| POST   | /api/register  | Public | Register new user   |
| POST   | /api/login     | Public | Login & get session |
| GET    | /api/me        | Auth   | Get current profile |
| PUT    | /api/profile   | Auth   | Update profile      |

### KYC Management
| Method | Endpoint              | Access | Description              |
|--------|-----------------------|--------|--------------------------|
| POST   | /api/uploadKYC        | User   | Upload KYC doc (file)    |
| GET    | /api/status           | User   | Get KYC status           |
| PUT    | /api/verify/:userId   | Admin  | Verify user's KYC        |
| PUT    | /api/reject/:userId   | Admin  | Reject user's KYC        |
| GET    | /api/all              | Admin  | List all KYC records     |

### Access Requests
| Method | Endpoint                     | Access     | Description              |
|--------|------------------------------|------------|--------------------------|
| POST   | /api/requestAccess           | Bank/Admin | Request KYC access       |
| POST   | /api/approveAccess/:requestId| User       | Approve access request   |
| POST   | /api/denyAccess/:requestId   | User       | Deny access request      |
| GET    | /api/incoming                | Auth       | View incoming requests   |
| GET    | /api/outgoing                | Auth       | View outgoing requests   |

### Health
| Method | Endpoint     | Access | Description    |
|--------|-------------|--------|----------------|
| GET    | /api/health | Public | Health check   |

---

## 🔐 Authentication Flow
1. **Register** → `POST /api/register` → Creates user in Supabase Auth + auto-creates profile via DB trigger → Returns session tokens
2. **Login** → `POST /api/login` → Supabase `signInWithPassword()` → Returns `access_token` + `refresh_token`
3. **Protected Routes** → Send `Authorization: Bearer <access_token>` → Server verifies token with `supabase.auth.getUser()`

---

## 🗄️ Database Tables (Supabase PostgreSQL)

| Table | Purpose |
|-------|---------|
| `profiles` | User info, role, wallet address, KYC status |
| `kyc_records` | KYC documents with IPFS hash & blockchain tx |
| `access_requests` | Who requested whose KYC data |
| `activity_logs` | Full audit trail of all actions |

RLS (Row Level Security) is enabled — users can only access their own data. Admin operations use the `service_role` key to bypass RLS.

---

## 🧪 Testing with cURL

### Register
```bash
curl -X POST http://localhost:5000/api/register \
  -H "Content-Type: application/json" \
  -d '{"name":"John","email":"john@test.com","password":"123456","role":"user"}'
```

### Login
```bash
curl -X POST http://localhost:5000/api/login \
  -H "Content-Type: application/json" \
  -d '{"email":"john@test.com","password":"123456"}'
```

### Upload KYC
```bash
curl -X POST http://localhost:5000/api/uploadKYC \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -F "document=@/path/to/document.pdf" \
  -F "documentType=aadhaar"
```

---

## 🛡️ Security
- Supabase Auth (JWT tokens)
- Helmet HTTP headers
- CORS configuration
- Rate limiting (100 req/15min, 20 for auth)
- Input validation (express-validator)
- Row Level Security (PostgreSQL RLS)
- Role-based access control (user/bank/admin)
