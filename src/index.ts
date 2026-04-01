import { Hono } from "hono";
import { randomBytes } from "crypto";
import db from "./db";

const app = new Hono();

// ─── Helpers ────────────────────────────────────────────────────────────────

function getUser(authHeader: string | undefined) {
  const token = authHeader?.replace("Bearer ", "");
  if (!token) return null;
  return db
    .prepare(
      `SELECT s.user_id, u.username, u.balance
       FROM sessions s JOIN users u ON s.user_id = u.id
       WHERE s.token = ? AND s.expires_at > datetime('now')`
    )
    .get(token) as { user_id: number; username: string; balance: number } | null;
}

function freshUser(id: number) {
  return db
    .prepare("SELECT id, username, balance FROM users WHERE id = ?")
    .get(id) as { id: number; username: string; balance: number };
}

// ─── Auth ────────────────────────────────────────────────────────────────────

app.post("/api/register", async (c) => {
  const { username, password } = await c.req.json();
  if (!username?.trim() || !password) {
    return c.json({ error: "Username and password required" }, 400);
  }
  if (username.trim().length < 2 || username.trim().length > 20) {
    return c.json({ error: "Username must be 2–20 characters" }, 400);
  }
  if (password.length < 4) {
    return c.json({ error: "Password must be at least 4 characters" }, 400);
  }
  try {
    const hash = await Bun.password.hash(password);
    const result = db
      .prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)")
      .run(username.trim(), hash);
    const userId = result.lastInsertRowid as number;
    const token = randomBytes(32).toString("hex");
    db.prepare(
      "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))"
    ).run(token, userId);
    return c.json({ token, user: freshUser(userId) });
  } catch (e: any) {
    if (e.message?.includes("UNIQUE")) {
      return c.json({ error: "Username already taken" }, 400);
    }
    throw e;
  }
});

app.post("/api/login", async (c) => {
  const { username, password } = await c.req.json();
  const user = db
    .prepare("SELECT * FROM users WHERE username = ?")
    .get(username) as any;
  if (!user) return c.json({ error: "Invalid credentials" }, 401);
  const valid = await Bun.password.verify(password, user.password_hash);
  if (!valid) return c.json({ error: "Invalid credentials" }, 401);
  const token = randomBytes(32).toString("hex");
  db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))"
  ).run(token, user.id);
  return c.json({ token, user: { id: user.id, username: user.username, balance: user.balance } });
});

app.get("/api/me", (c) => {
  const session = getUser(c.req.header("Authorization"));
  if (!session) return c.json({ error: "Unauthorized" }, 401);
  return c.json(freshUser(session.user_id));
});

app.post("/api/logout", (c) => {
  const token = c.req.header("Authorization")?.replace("Bearer ", "");
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  return c.json({ ok: true });
});

// ─── Markets ─────────────────────────────────────────────────────────────────

app.get("/api/markets", (c) => {
  const markets = db
    .prepare(
      `SELECT m.*, u.username AS creator_name
       FROM markets m JOIN users u ON m.creator_id = u.id
       ORDER BY
         CASE WHEN m.resolution IS NULL AND m.close_time > datetime('now') THEN 0
              WHEN m.resolution IS NULL THEN 1
              ELSE 2 END,
         m.created_at DESC`
    )
    .all();
  return c.json(markets);
});

app.post("/api/markets", async (c) => {
  const session = getUser(c.req.header("Authorization"));
  if (!session) return c.json({ error: "Unauthorized" }, 401);
  const { question, description, closeTime } = await c.req.json();
  if (!question?.trim()) return c.json({ error: "Question required" }, 400);
  if (!closeTime) return c.json({ error: "Close time required" }, 400);
  if (new Date(closeTime) <= new Date()) {
    return c.json({ error: "Close time must be in the future" }, 400);
  }
  const result = db
    .prepare(
      "INSERT INTO markets (creator_id, question, description, close_time) VALUES (?, ?, ?, ?)"
    )
    .run(session.user_id, question.trim(), description?.trim() ?? "", closeTime);
  const market = db
    .prepare(
      `SELECT m.*, u.username AS creator_name
       FROM markets m JOIN users u ON m.creator_id = u.id
       WHERE m.id = ?`
    )
    .get(result.lastInsertRowid);
  return c.json(market);
});

app.get("/api/markets/:id", (c) => {
  const id = c.req.param("id");
  const market = db
    .prepare(
      `SELECT m.*, u.username AS creator_name
       FROM markets m JOIN users u ON m.creator_id = u.id
       WHERE m.id = ?`
    )
    .get(id);
  if (!market) return c.json({ error: "Market not found" }, 404);
  const bets = db
    .prepare(
      `SELECT b.*, u.username
       FROM bets b JOIN users u ON b.user_id = u.id
       WHERE b.market_id = ?
       ORDER BY b.created_at DESC`
    )
    .all(id);
  return c.json({ market, bets });
});

// ─── Betting ──────────────────────────────────────────────────────────────────

app.post("/api/markets/:id/bet", async (c) => {
  const session = getUser(c.req.header("Authorization"));
  if (!session) return c.json({ error: "Unauthorized" }, 401);

  const marketId = c.req.param("id");
  const { position, amount } = await c.req.json();

  if (!["YES", "NO"].includes(position)) {
    return c.json({ error: "Position must be YES or NO" }, 400);
  }
  const betAmount = parseFloat(amount);
  if (isNaN(betAmount) || betAmount < 0.01) {
    return c.json({ error: "Minimum bet is $0.01" }, 400);
  }

  const placeBet = db.transaction(() => {
    const market = db
      .prepare("SELECT * FROM markets WHERE id = ? AND resolution IS NULL")
      .get(marketId) as any;
    if (!market) throw new Error("Market not found or already resolved");
    if (new Date(market.close_time) < new Date()) {
      throw new Error("Market is closed — betting is no longer allowed");
    }
    const user = db
      .prepare("SELECT balance FROM users WHERE id = ?")
      .get(session.user_id) as any;
    if (user.balance < betAmount) {
      throw new Error(
        `Insufficient balance — you have $${user.balance.toFixed(2)}`
      );
    }
    db.prepare("UPDATE users SET balance = balance - ? WHERE id = ?").run(
      betAmount,
      session.user_id
    );
    if (position === "YES") {
      db.prepare("UPDATE markets SET yes_pool = yes_pool + ? WHERE id = ?").run(
        betAmount,
        marketId
      );
    } else {
      db.prepare("UPDATE markets SET no_pool = no_pool + ? WHERE id = ?").run(
        betAmount,
        marketId
      );
    }
    db.prepare(
      "INSERT INTO bets (user_id, market_id, position, amount) VALUES (?, ?, ?, ?)"
    ).run(session.user_id, marketId, position, betAmount);
  });

  try {
    placeBet();
    return c.json({ success: true, newBalance: freshUser(session.user_id).balance });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// ─── Resolution ───────────────────────────────────────────────────────────────

app.post("/api/markets/:id/resolve", async (c) => {
  const session = getUser(c.req.header("Authorization"));
  if (!session) return c.json({ error: "Unauthorized" }, 401);

  const marketId = c.req.param("id");
  const { resolution } = await c.req.json();
  if (!["YES", "NO"].includes(resolution)) {
    return c.json({ error: "Resolution must be YES or NO" }, 400);
  }

  const resolve = db.transaction(() => {
    const market = db
      .prepare("SELECT * FROM markets WHERE id = ? AND resolution IS NULL")
      .get(marketId) as any;
    if (!market) throw new Error("Market not found or already resolved");
    if (market.creator_id !== session.user_id) {
      throw new Error("Only the market creator can resolve it");
    }

    const winPool = resolution === "YES" ? market.yes_pool : market.no_pool;
    const totalPool = market.yes_pool + market.no_pool;

    const winBets = db
      .prepare("SELECT * FROM bets WHERE market_id = ? AND position = ?")
      .all(marketId, resolution) as any[];

    for (const bet of winBets) {
      const payout = winPool > 0 ? (bet.amount / winPool) * totalPool : 0;
      db.prepare("UPDATE users SET balance = balance + ? WHERE id = ?").run(
        payout,
        bet.user_id
      );
      db.prepare("UPDATE bets SET payout = ? WHERE id = ?").run(payout, bet.id);
    }
    // mark losers
    db.prepare(
      "UPDATE bets SET payout = 0 WHERE market_id = ? AND position != ? AND payout IS NULL"
    ).run(marketId, resolution);

    db.prepare(
      "UPDATE markets SET resolution = ?, resolved_at = datetime('now') WHERE id = ?"
    ).run(resolution, marketId);
  });

  try {
    resolve();
    const market = db
      .prepare(
        `SELECT m.*, u.username AS creator_name
         FROM markets m JOIN users u ON m.creator_id = u.id
         WHERE m.id = ?`
      )
      .get(marketId);
    return c.json(market);
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// ─── Users ────────────────────────────────────────────────────────────────────

app.get("/api/leaderboard", (c) => {
  const users = db
    .prepare(
      `SELECT
         u.id, u.username, u.balance,
         COUNT(b.id) AS total_bets,
         SUM(CASE WHEN b.payout IS NOT NULL AND b.payout > 0 THEN 1 ELSE 0 END) AS won_bets,
         SUM(CASE WHEN b.payout = 0 THEN 1 ELSE 0 END) AS lost_bets,
         COALESCE(SUM(b.payout - b.amount), 0) AS net_profit
       FROM users u
       LEFT JOIN bets b ON b.user_id = u.id
       GROUP BY u.id
       ORDER BY u.balance DESC
       LIMIT 50`
    )
    .all();
  return c.json(users);
});

app.get("/api/my-bets", (c) => {
  const session = getUser(c.req.header("Authorization"));
  if (!session) return c.json({ error: "Unauthorized" }, 401);
  const bets = db
    .prepare(
      `SELECT b.*, m.question, m.resolution, m.yes_pool, m.no_pool, m.close_time
       FROM bets b JOIN markets m ON b.market_id = m.id
       WHERE b.user_id = ?
       ORDER BY b.created_at DESC`
    )
    .all(session.user_id);
  return c.json(bets);
});

// ─── Static files ─────────────────────────────────────────────────────────────

app.get("/", async (c) => {
  return c.html(await Bun.file("public/index.html").text());
});
app.get("/style.css", async (c) => {
  return new Response(await Bun.file("public/style.css").text(), {
    headers: { "Content-Type": "text/css" },
  });
});
app.get("/app.js", async (c) => {
  return new Response(await Bun.file("public/app.js").text(), {
    headers: { "Content-Type": "application/javascript" },
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────

const port = parseInt(process.env.PORT ?? "3000");
console.log(`\n🚀  Folymarket running at http://localhost:${port}\n`);

export default { port, fetch: app.fetch };
