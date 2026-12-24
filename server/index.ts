import { createGameServer } from './create.ts'

const PORT = Number(process.env.PORT ?? 3001)
const isProd = process.env.NODE_ENV === 'production'
const httpServer = createGameServer({ serveClient: isProd })

httpServer.listen(PORT, () => {
  console.log(`MathRush server listening on http://localhost:${PORT}`)
})
