# Infrastructure & Self-Hosted Services

## Local & Docker Compose Stack (`infrastructure/docker/docker-compose.yml`)
| Service | Image / Port | Purpose |
|---|---|---|
| **PostgreSQL 16** | `postgres:16-alpine` (`5432` Docker / `5433` local `ensure-db`) | Primary relational store |
| **Redis 7** | `redis:7-alpine` (`6379`) | Optional Socket.IO adapter & BullMQ queue (`REDIS_ENABLED=true`) |
| **MinIO** | `minio/minio:latest` (`9000` / `9001`) | S3-compatible object storage for encrypted media |
| **Coturn** | `coturn/coturn:latest` (`3478`, `5349`, `49152-49200/udp`) | STUN/TURN NAT traversal (`infrastructure/coturn/turnserver.conf`) |
| **LiveKit SFU** | `livekit/livekit-server:latest` (`7880`, `7881`, `50000-50200/udp`) | Group voice calling SFU (`infrastructure/livekit/livekit.yaml`) |
