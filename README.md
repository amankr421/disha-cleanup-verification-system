# DISHA - Digital Intelligence for Sustainable Human Action

DISHA is a community-driven environmental action platform for reporting, claiming, cleaning, and verifying issues with before/after evidence, ML-assisted verification, and role-based dashboards for citizens, communities, NGOs, and platform admins.

## What The Platform Does

- Reports environmental issues with images, location data, and categories.
- Lets users claim, release, comment on, and close cleanup tasks.
- Verifies cleanup evidence with a Python ML service that blends heuristics and a trained model when available.
- Rewards verified cleanup activity with points, badges, and leaderboard rankings.
- Provides real-time notifications through Socket.IO.
- Gives NGOs and platform admins analytics, issue review controls, and moderation tools.

## Key Features

- Geo-tagged issue reporting with before and after images.
- Cleanup workflow support: claim, release, upload after-image, comment, and status updates.
- ML verification using image comparison, garbage detection, clean-area checks, and confidence scoring.
- Community creation, joining, leaving, and community-specific cleanup coordination.
- Dynamic rankings for users and communities.
- Rewards and badge progression with points history.
- Real-time notifications and unread counts.
- NGO dashboard with verified reports, regional stats, and ML metrics.
- Platform admin panel for issue review, user management, and community management.
- Authentication with email/password and Google login.
- Role-based access control for user, community admin, NGO, and platform admin roles.

## Project Structure

```
DISHA/
├── frontend/        # React frontend application
├── backend/         # Node.js / Express API server
├── ml-service/      # Python FastAPI ML microservice
└── docs/            # SRS and upgrade notes
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, React Router, Recharts, Leaflet, Socket.IO client |
| Backend | Node.js, Express, MongoDB, Mongoose, Socket.IO |
| Authentication | JWT, Google OAuth 2.0, email verification |
| File Uploads | Cloudinary, Multer |
| ML Service | FastAPI, OpenCV, NumPy, Pillow, optional Keras model |
| Notifications | Socket.IO and MongoDB-backed notification store |
| Deployment | Docker / Docker Compose |

## Quick Start

### Prerequisites

- Node.js 18 or newer
- Python 3.9 or newer
- MongoDB 6 or newer
- npm and pip

### Option 1: Docker Compose

```bash
docker compose up --build
```

This starts MongoDB, backend, ML service, and frontend on the default ports.

### Option 2: Run Locally

Backend:

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Frontend:

```bash
cd frontend
npm install
cp .env.example .env
npm start
```

ML service:

```bash
cd ml-service
python -m venv .venv
.\.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python app.py
```

> Note: use Python 3.11 or 3.12 x64 for `ml-service`. The pinned ML packages, especially `numpy==1.26.3` and `tensorflow==2.15.0`, do not install cleanly on Python 3.14 or on 32-bit Python builds on Windows.

## Environment Variables

### Backend `.env`

```env
PORT=5001
NODE_ENV=development
MONGO_URI=mongodb://localhost:27017/disha
JWT_SECRET=your_jwt_secret
JWT_EXPIRE=7d
FRONTEND_URL=http://localhost:3000
ML_SERVICE_URL=http://localhost:8000
ML_CALLBACK_SECRET=your_shared_ml_secret
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
SMTP_HOST=your_smtp_host
SMTP_PORT=587
SMTP_USER=your_smtp_user
SMTP_PASS=your_smtp_pass
FROM_EMAIL=noreply@disha.com
ADMIN_EMAIL=admin@disha.com
ADMIN_PASSWORD=your_admin_password
ADMIN_NAME=DISHA Super Admin
CONFIDENCE_THRESHOLD=0.60
```

### Frontend `.env`

```env
REACT_APP_API_URL=http://localhost:5001/api
REACT_APP_GOOGLE_MAPS_KEY=your_google_maps_key
REACT_APP_GOOGLE_CLIENT_ID=your_google_client_id
```

### ML Service `.env`

```env
PORT=8000
MODEL_PATH=./models/cleanup_pair_classifier.keras
MODEL_INPUT_SIZE=224
CONFIDENCE_THRESHOLD=0.60
HEURISTIC_WEIGHT=0.65
TRAINED_MODEL_WEIGHT=0.35
```

## Main User Flows

- Home page with platform overview, stats, and feature highlights.
- Public issue list and issue detail pages.
- Authenticated issue reporting with image upload and location data.
- Community list, community detail, and community creation flows.
- Personal dashboard with stats, notifications, badges, rewards, and reports.
- Leaderboard for user ranking.
- NGO dashboard for verified impact reporting and exports.
- Admin panel for issue triage, user edits, and community moderation.

## Core API Areas

- `/api/auth` - registration, login, Google auth, and email verification.
- `/api/issues` - issue reporting, claiming, after-image upload, comments, and status updates.
- `/api/communities` - community browse, join, leave, and create.
- `/api/rankings` - top users, top communities, and ranking recomputation.
- `/api/rewards` - user reward history.
- `/api/notifications` - unread notifications and read state updates.
- `/api/ngo` - NGO analytics and verified report views.
- `/api/admin` - admin overview, issue review, user management, and community management.
- `/api/ml` - ML verification callback and admin re-verification trigger.

## Notes

- The backend seeds a default platform admin from `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` when configured.
- Image uploads are stored in Cloudinary through the backend upload middleware.
- ML verification is handled by the FastAPI service in `ml-service/app.py`, which returns a confidence score, verdict, and model metadata.
