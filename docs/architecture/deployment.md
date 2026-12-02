# Zookd Messenger — Deployment & Hosting Architecture

## Development / Staging / Production Profiles
- **Development (`$0`)**: Local PostgreSQL (`5433`), `REDIS_ENABLED=false` (in-memory fallback), `STORAGE_DRIVER=local`, Google STUN, optional local LiveKit Docker container.
- **Staging / Free Cloud (`$0`)**: Render Web Service (Docker API + Socket.IO), Neon.tech PostgreSQL 16, Vercel Web SPA (`apps/web`), Firebase Phone Auth. *(Note: Render free tier sleeps after 15m and does not include Coturn TURN or LiveKit SFU).*
- **Production (Full Media & Group Calling)**:
  - **API & Socket.IO**: Multi-instance Node.js behind HTTPS/WSS sticky load balancer with `REDIS_ENABLED=true` (`@socket.io/redis-adapter` + BullMQ worker).
  - **PostgreSQL 16**: Managed Neon/RDS with automated daily backups and connection pooling.
  - **TURN + LiveKit SFU**: Dedicated low-latency VM/cluster running `coturn` (UDP/TCP 3478, TLS 5349) and `livekit-server` (7880/7881 + UDP 50000–50200), or managed LiveKit Cloud.
  - **Object Storage**: S3 / Cloudflare R2 / MinIO (`STORAGE_DRIVER=s3|r2|minio`) with presigned URLs.
  - **Mobile**: Signed EAS builds (`eas build --platform android|ios --profile production`) with `google-services.json`, FCM, APNs/PushKit VoIP certificates, and CallKit/Android Telecom native plugins.
