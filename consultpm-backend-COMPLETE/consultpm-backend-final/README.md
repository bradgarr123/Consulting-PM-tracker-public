# ConsultPM Backend

Backend API for the Consulting Project Management Tracker system.

## Overview

RESTful API built with Node.js, Express, TypeScript, and PostgreSQL. Features include:

- JWT-based authentication with refresh tokens
- Role-based access control (Admin, Consultant, Client, Guest)
- Document management with Google Drive integration
- Task management with decision trees
- Notification system with email/SMS escalations
- Google Cloud Storage for versioning
- AWS SNS for SMS notifications

## Tech Stack

- **Runtime:** Node.js 20+
- **Framework:** Express.js
- **Language:** TypeScript
- **Database:** PostgreSQL 15+
- **ORM:** Prisma
- **Cache/Queue:** Redis
- **Authentication:** JWT (jsonwebtoken)
- **Validation:** Zod
- **Cloud Services:** Google Cloud Storage, Google Drive API, AWS SNS

## Prerequisites

- Node.js 20+ and pnpm
- Docker and Docker Compose (for local database)
- PostgreSQL 15+ (if not using Docker)
- Redis 7+ (if not using Docker)
- Google Cloud service account with Drive API and Cloud Storage access
- AWS account with SNS access

## Getting Started

### 1. Clone and Install

```bash
cd consultpm-backend
pnpm install
```

### 2. Environment Setup

Copy the example environment file and configure:

```bash
cp .env.example .env
```

Edit `.env` with your configuration:

```env
# Server
NODE_ENV=development
PORT=8080
API_VERSION=v1

# Database
DATABASE_URL=postgresql://consultpm_user:consultpm_password@localhost:5432/consultpm

# Redis
REDIS_URL=redis://localhost:6379

# JWT Secrets (generate secure random strings)
JWT_SECRET=your_super_secret_jwt_key_min_32_chars
JWT_REFRESH_SECRET=your_super_secret_refresh_key_min_32_chars
JWT_EXPIRES_IN=1h
JWT_REFRESH_EXPIRES_IN=30d

# Google Cloud
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@project-id.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GCS_BUCKET_NAME=consultpm-documents

# AWS
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_aws_access_key
AWS_SECRET_ACCESS_KEY=your_aws_secret_key

# Email (Optional - for SendGrid or AWS SES)
EMAIL_FROM=noreply@consultpm.com
SENDGRID_API_KEY=your_sendgrid_key
# OR
AWS_SES_REGION=us-east-1

# Frontend URL (for CORS)
FRONTEND_URL=http://localhost:5173
```

**Security Note:** Never commit `.env` to version control!

### 3. Start Database Services

Using Docker Compose:

```bash
docker-compose up -d
```

This starts PostgreSQL and Redis containers.

Verify services are running:

```bash
docker-compose ps
```

### 4. Database Setup

Generate Prisma client:

```bash
pnpm run prisma:generate
```

Run migrations:

```bash
pnpm run prisma:migrate
```

(Optional) Open Prisma Studio to view database:

```bash
pnpm run prisma:studio
```

### 5. Start Development Server

```bash
pnpm run dev
```

The server will start on `http://localhost:8080`

## Available Scripts

- `pnpm run dev` - Start development server with hot reload
- `pnpm run build` - Build for production
- `pnpm run start` - Start production server
- `pnpm run prisma:generate` - Generate Prisma client
- `pnpm run prisma:migrate` - Run database migrations
- `pnpm run prisma:studio` - Open Prisma Studio
- `pnpm test` - Run tests
- `pnpm run lint` - Lint code
- `pnpm run format` - Format code with Prettier

## API Documentation

### Base URL

```
http://localhost:8080/api/v1
```

### Authentication Endpoints

#### Register
```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "firstName": "John",
  "lastName": "Doe",
  "role": "consultant",
  "phoneNumber": "+1234567890"
}
```

#### Login
```http
POST /auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "role": "consultant"
    },
    "tokens": {
      "accessToken": "eyJhbGc...",
      "expiresIn": 3600
    }
  }
}
```

#### Refresh Token
```http
POST /auth/refresh-token
Cookie: refreshToken=eyJhbGc...
```

#### Logout
```http
POST /auth/logout
Authorization: Bearer <access_token>
```

#### Get Current User
```http
GET /auth/me
Authorization: Bearer <access_token>
```

### Standard Response Format

**Success:**
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "timestamp": "2026-02-15T10:30:00Z",
    "requestId": "uuid"
  }
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "details": { ... }
  },
  "meta": {
    "timestamp": "2026-02-15T10:30:00Z",
    "requestId": "uuid"
  }
}
```

### Health Check

```http
GET /health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2026-02-15T10:30:00Z",
  "uptime": 12345
}
```

## Project Structure

```
consultpm-backend/
├── src/
│   ├── index.ts                 # Application entry point
│   ├── app.ts                   # Express app setup
│   ├── config/                  # Configuration files
│   │   ├── database.ts          # Prisma client
│   │   ├── env.ts               # Environment variables
│   │   ├── google-cloud.ts      # GCS & Drive setup
│   │   └── aws.ts               # AWS SNS setup
│   ├── middleware/              # Express middleware
│   │   ├── auth.ts              # JWT authentication
│   │   ├── errorHandler.ts     # Error handling
│   │   ├── validation.ts        # Request validation
│   │   └── rateLimiter.ts       # Rate limiting
│   ├── modules/                 # Feature modules
│   │   └── auth/                # Authentication module
│   │       ├── auth.controller.ts
│   │       ├── auth.service.ts
│   │       ├── auth.routes.ts
│   │       └── auth.validation.ts
│   ├── types/                   # TypeScript types
│   │   └── shared.ts            # Shared types
│   ├── utils/                   # Utility functions
│   │   ├── jwt.ts               # JWT helpers
│   │   ├── password.ts          # Password hashing
│   │   ├── date.ts              # Date utilities
│   │   └── logger.ts            # Winston logger
│   └── jobs/                    # Background jobs (TODO)
├── prisma/
│   ├── schema.prisma            # Database schema
│   └── migrations/              # Migration files
├── tests/                       # Test files (TODO)
├── .env.example                 # Environment template
├── .gitignore
├── docker-compose.yml           # PostgreSQL & Redis
├── package.json
├── tsconfig.json
└── README.md
```

## Database Schema

The database uses PostgreSQL with the following main entities:

- **Users** - System users (admin, consultant, client, guest)
- **Clients** - Organizations/companies
- **Projects** - Client projects
- **Tasks** - Project tasks with 2-level hierarchy and decision trees
- **Documents** - Files with versioning and approval workflow
- **Notifications** - In-app, email, and SMS notifications
- **Templates** - Project templates for reuse
- **Activity Logs** - Audit trail

See `prisma/schema.prisma` for complete schema.

## Google Cloud Setup

### 1. Create Service Account

1. Go to Google Cloud Console
2. Create a new service account
3. Grant permissions:
   - Storage Admin (for GCS)
   - Drive API access
4. Download JSON key file

### 2. Enable APIs

- Google Drive API
- Cloud Storage API

### 3. Create GCS Bucket

```bash
gsutil mb gs://consultpm-documents
gsutil versioning set on gs://consultpm-documents
```

### 4. Configure Environment

Extract from JSON key:
- Service account email → `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- Private key → `GOOGLE_PRIVATE_KEY`

## AWS Setup

### 1. Create IAM User

1. Go to AWS IAM Console
2. Create user with programmatic access
3. Attach policy: `AmazonSNSFullAccess`
4. Save access key ID and secret

### 2. Configure Environment

```env
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_key
AWS_SECRET_ACCESS_KEY=your_secret
```

## Security Best Practices

1. **API Keys**: Never commit `.env` files. Use environment variables in production.
2. **JWT Secrets**: Use strong, random 32+ character strings
3. **HTTPS**: Always use HTTPS in production
4. **Rate Limiting**: Configured for API routes (100 requests/15 min)
5. **Input Validation**: All inputs validated with Zod
6. **SQL Injection**: Protected by Prisma ORM
7. **XSS**: Helmet.js sets security headers
8. **CORS**: Restricted to frontend URL only

## Troubleshooting

### Database Connection Failed

```bash
# Check PostgreSQL is running
docker-compose ps

# Restart services
docker-compose restart

# Check logs
docker-compose logs postgres
```

### Migration Errors

```bash
# Reset database (WARNING: deletes all data)
pnpm run prisma:migrate reset

# Generate new migration
pnpm run prisma:migrate dev --name description
```

### Port Already in Use

```bash
# Find and kill process using port 8080
lsof -ti:8080 | xargs kill -9
```

## Testing

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm run test:watch

# Run tests with coverage
pnpm run test:coverage
```

## Deployment

### Build for Production

```bash
pnpm run build
```

This creates optimized code in `dist/` directory.

### Environment Variables

Ensure all production environment variables are set:
- Use managed secrets (AWS Secrets Manager, GCP Secret Manager)
- Never commit production credentials
- Set `NODE_ENV=production`

### Run Production Server

```bash
pnpm start
```

## Next Steps

Builder AIs should implement the following modules in order:

1. ✅ **Backend Foundation** (COMPLETED)
   - Express setup
   - Database configuration
   - Authentication system
   - Middleware
   - Utilities

2. **Projects & Tasks Module** (Builder AI #2)
   - Project CRUD
   - Task CRUD with 2-level hierarchy
   - Decision tree logic
   - Dependencies and critical path
   - Health scoring

3. **Documents Module** (Builder AI #3)
   - Document CRUD
   - Google Drive integration
   - Check-in/check-out locking
   - Version control with GCS
   - Approval workflow

4. **Notifications Module** (Builder AI #4)
   - Notification CRUD
   - Escalation engine
   - Email service
   - SMS service
   - Background jobs

5. **Dashboard & Templates** (Builder AI #5)
   - Dashboard APIs
   - Template system
   - Guest users
   - Analytics

## Contributing

1. Create feature branch from `develop`
2. Make changes
3. Run tests and linting
4. Submit pull request

## License

ISC
