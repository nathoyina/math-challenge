import { createGameServer } from '../server/create.ts'

// Vercel invokes this function at /api/socket-io and does not forward
// /api/socket-io/socket.io. Socket.IO must listen on the function path itself.
export default createGameServer({ socketPath: '/api/socket-io' })
