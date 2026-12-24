# MathRush

A multiplayer math challenge inspired by speed-round party games. Players race a countdown on addition, subtraction, multiplication, and division. Faster correct answers score more.

## Play

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

- **Practice** is a single-player sprint.
- **Multiplayer** creates a 4-letter room for up to 5 players.
- Each question has a countdown. The next question waits until every player has answered, or until time runs out. A correct answer scores 200–1000 points based on remaining time.
- Questions last 20 seconds. Addition and subtraction above 20 use the column algorithm, with 30 seconds to show every rename and the answer.
- Division uses divisors up to 9.
- Upbeat music starts after the first tap or key press. Use the music button to mute it.

## Production

```bash
npm run build
npm start
```

The production server listens on port `3001` and serves the built client.

On Vercel, the built client is static and the game server runs as the `/api/socket-io` function. The browser connects to that path with WebSockets. The function is allowed to run for 300 seconds so a full match can finish, and the client restores its seat after a dropped socket.
