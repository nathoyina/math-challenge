import { createGameServer } from '../server/create.ts'

// Vercel serves this function at /api/socket-io and upgrades WebSockets there.
// The client connects with path /api/socket-io/socket.io and the websocket transport.
export default createGameServer()
