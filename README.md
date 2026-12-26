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
- **听写** is the handwritten Chinese dictation game. Open it from the game picker, or with `?dictation` / `?room=ABCD`.
- Dictation multiplayer rooms hold up to 10 players.

## Chinese writing score

Each character is marked right or wrong from the handwriting. A word scores `round(100 × correct characters ÷ characters in the word)`, so a two-character word can earn 0, 50, or 100. The seven core words add up to 700. A bonus word, when the day has one, adds up to 100 more.

The Chinese age does not come from the point total. It comes from the hardest word you wrote completely, then moves up by at most two grades for partial harder words and a completed bonus. Mastery starts at 100 and drops for misses on words at or below that level, for a slow average time, and for three or more skips. Mastery of 85+ is Top, 60–84 is Average, and below 60 is Failing. Neatness is shown after the test and does not change the score or the age.

Survival is separate: you keep going wave after wave, and the result is how many waves you lasted.

## Production

```bash
npm run build
npm start
```

The production server listens on port `3001` and serves the built client.

On Vercel, the built client is static and the game server runs as the `/api/socket-io` function. The browser connects to that path with WebSockets. The function is allowed to run for 300 seconds so a full match can finish, and the client restores its seat after a dropped socket.
