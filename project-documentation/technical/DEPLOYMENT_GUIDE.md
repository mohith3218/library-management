# Deployment guide

The prepared architecture is one Render Node service serving frontend/dist and Express. The root render.yaml specifies npm ci --include=dev && npm run build, npm run start, Node 24.22.1 and /api/v1/health/ready. Automatic deployment is disabled. MongoDB must be a replica set or sharded cluster for transactions and change streams.

Use approved staging settings from the environment examples. MongoDB cover storage and preview mail are defaults. SMTP and Cloudinary are optional. External services and Render are unverified. Separate Vercel frontend hosting requires an equivalent REST and Socket.IO proxy that must be tested.

Sources: render.yaml, README.md, docs/PHASE_9.md. Provider references https://render.com/docs/blueprint-spec and https://render.com/docs/node-version.
