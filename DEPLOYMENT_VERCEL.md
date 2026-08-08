# 🚀 Deploying Campus Skill Connect Backend on Vercel

This guide walks you through deploying the **Express.js backend** to **Vercel Serverless Functions**.

---

## 📋 Prerequisites

1. **Vercel Account**: Sign up or log in at [vercel.com](https://vercel.com).
2. **MongoDB Atlas Network Access (Critical ⚠️)**:
   - Go to [MongoDB Atlas](https://cloud.mongodb.com/).
   - Click **Security** ➔ **Network Access**.
   - Click **+ Add IP Address**.
   - Select **Allow Access from Anywhere (`0.0.0.0/0`)** and click **Confirm**.
   - *Why?* Vercel functions execute in dynamic cloud IP ranges that change on every request. Whitelisting `0.0.0.0/0` ensures Vercel serverless functions can always reach your MongoDB cluster.
3. **Cloudinary Account**: Make sure your Cloudinary credentials are handy for avatar/resume/chat uploads.
4. **Google App Password**: Ensure your Gmail App Password is configured for sending verification OTPs.

---

## 🛠️ Method 1: Deploy via Vercel Dashboard (Recommended)

### Step 1: Push Code to GitHub
Ensure all latest backend changes are pushed to your GitHub repository:
```bash
git add .
git commit -m "Configure backend for Vercel serverless deployment"
git push origin main
```

### Step 2: Import Project in Vercel
1. Go to [vercel.com/new](https://vercel.com/new).
2. Select your GitHub repository (`Campus-Skill-Connect`).
3. Under **Project Name**, name it (e.g. `campus-skill-connect-backend`).
4. Under **Root Directory**, click **Edit** and select `backend`.
5. Under **Framework Preset**, leave it as **Other**.

### Step 3: Configure Environment Variables
Expand the **Environment Variables** section and add the following keys from your `.env`:

| Key | Example / Description |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `MONGO_URI` | `mongodb+srv://<user>:<pass>@cluster9.xvcygh1.mongodb.net/campus-skill-connect?retryWrites=true&w=majority` |
| `JWT_SECRET` | `supersecret12345` |
| `EMAIL_USER` | `campusskillconnect.csk@gmail.com` |
| `EMAIL_PASS` | `nmhd itrg clvc wmho` (your Google App Password) |
| `CLOUDINARY_CLOUD_NAME` | `dei5kd5jo` |
| `CLOUDINARY_API_KEY` | `381281564789964` |
| `CLOUDINARY_API_SECRET` | `WVmR5QrpEkbcO-gInLvex_do_Ts` |
| `FRONTEND_URL` | `https://your-frontend-domain.vercel.app` (or your production frontend URL) |

### Step 4: Deploy
Click **Deploy**. Vercel will build the serverless functions in ~20-30 seconds and provide you with a production URL (e.g., `https://campus-skill-connect-backend.vercel.app`).

---

## ⚡ Method 2: Deploy via Vercel CLI

You can also deploy directly from your terminal using the Vercel CLI:

```bash
# Navigate to the backend directory
cd backend

# Deploy to preview
npx vercel

# Deploy to production
npx vercel --prod
```
During the prompt:
- **Set up and deploy?** -> `Y`
- **Which scope?** -> (Select your personal or team account)
- **Link to existing project?** -> `N`
- **What’s your project’s name?** -> `campus-skill-connect-backend`
- **In which directory is your code located?** -> `./`

Then add your environment variables in the Vercel dashboard under **Project Settings ➔ Environment Variables** and redeploy.

---

## 🔍 How to Verify Deployment

1. **Check Root Status**:
   Visit:
   `https://<your-vercel-deployment>.vercel.app/`
   Expected response:
   ```json
   {
     "status": "Campus Skill Connect Backend API is active",
     "environment": "production",
     "version": "1.0.0",
     "docs": "/api/health"
   }
   ```

2. **Check Database Connection**:
   Visit:
   `https://<your-vercel-deployment>.vercel.app/api/health`
   Expected response:
   ```json
   {
     "status": "Server is running",
     "database": "Connected",
     "dbName": "campus-skill-connect"
   }
   ```

---

## 💡 Important Architecture Notes

- **Database Connection Caching**: The backend is configured with `config/db.js` which caches database connections globally across cold-starts and serverless lambda invocations.
- **CORS Handling**: `app.js` is configured to allow `localhost:5173`, `localhost:3000`, any `*.vercel.app` preview URL, and your `FRONTEND_URL`.
- **Local Development**: You can continue to run the local server with full WebSockets / Socket.IO support using:
  ```bash
  npm run dev
  # or
  node server.js
  ```
- **Socket.IO in Serverless**: Vercel Serverless Functions do not support long-lived persistent WebSocket connections. All REST routes (Authentication, OTP, Tutors Search, Requests, Sessions, Connections, Cloudinary File Uploads, Email notifications) work 100% on Vercel. For local development, Socket.IO continues to function normally.
