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

## Services and limitations

No extra secrets, Redis, or database are required for the current implementation.
Rooms are stored in server memory and are lost on restart; this is inherited
behavior, not durable storage. The existing room/host authorization should be
reviewed before using this app for public tournaments.

Keep the existing stack and workspace structure unless the user requests changes.
