# AutoChess Ban/Pick Arena

This imported project retains its npm workspace structure: React/Vite frontend in
`apps/web`, Express/Socket.IO backend in `apps/server`, and shared TypeScript logic
in `packages/shared`.

## Running on Replit

- Use the **Start application** workflow (Run button), which runs `npm run dev`.
- The `predev` script builds the shared package before launching both apps.
- Vite listens on `0.0.0.0:5000` and accepts Replit's preview host.
- The backend listens on port 4000. Vite proxies `/api`, `/health`, and
  `/socket.io` (including WebSockets) to it.
- Browser requests use the same origin by default. `VITE_BACKEND_URL` remains
  available for installations with a separate backend.
- To build all packages in dependency order, run `npm run build`.
- Production publishing builds with `npm run build` and starts with `npm start`.
  The production server serves the built web app, REST API, and Socket.IO on the
  deployment-provided port (5000 when run locally without `PORT`).
- Publishing targets Cloud Run in `.replit`; the realtime design (Socket.IO + in-memory
  room state) needs a single warm instance, so scale to zero is the only safe setting.

## Services and limitations

- MongoDB is required: `DATABASE_URL` must point at a reachable database. Finished rooms
  and accounts are the only things written there.
- Live rooms stay in server memory and are lost on restart; Socket.IO has no adapter, so
  the service must run as a single instance.
- In production (`NODE_ENV=production`) `JWT_SECRET` and `ADMIN_TOKEN` are mandatory;
  players must register an account before creating or joining a room.
- Redis is not part of the stack any more (`REDIS_URL` and `redisService` were removed).

Keep the existing stack and workspace structure unless the user requests changes.
