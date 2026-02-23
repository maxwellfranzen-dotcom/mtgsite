const express = require("express")
const sqlite3 = require("sqlite3").verbose()
const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args))
const app = express()

app.use(express.json())
app.use(express.static("public"))

const db = new sqlite3.Database("./database.db")

// Create tables
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS holdings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scryfall_id TEXT,
      name TEXT,
      quantity INTEGER
    )
  `)

  db.run(`
    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scryfall_id TEXT,
      date TEXT,
      price REAL
    )
  `)
})

// Search Scryfall
app.get("/search", async (req, res) => {
  const q = req.query.q
  const response = await fetch(`https://api.scryfall.com/cards/search?q=${q}`)
  const data = await response.json()
  res.json(data.data)
})

// Add card
app.post("/add", (req, res) => {
  const { scryfall_id, name, quantity } = req.body
  db.run(
    "INSERT INTO holdings (scryfall_id, name, quantity) VALUES (?, ?, ?)",
    [scryfall_id, name, quantity],
    () => res.json({ success: true })
  )
})

// Get portfolio value
app.get("/portfolio", (req, res) => {
  db.all("SELECT * FROM holdings", async (err, rows) => {
    let total = 0

    for (let row of rows) {
      const response = await fetch(`https://api.scryfall.com/cards/${row.scryfall_id}`)
      const data = await response.json()
      const price = parseFloat(data.prices.usd || 0)
      total += price * row.quantity
    }

    res.json({ total })
  })
})

// Daily snapshot route (run manually or via cron)
app.get("/snapshot", async (req, res) => {
  db.all("SELECT * FROM holdings", async (err, rows) => {
    const today = new Date().toISOString().split("T")[0]

    for (let row of rows) {
      const response = await fetch(`https://api.scryfall.com/cards/${row.scryfall_id}`)
      const data = await response.json()
      const price = parseFloat(data.prices.usd || 0)

      db.run(
        "INSERT INTO price_history (scryfall_id, date, price) VALUES (?, ?, ?)",
        [row.scryfall_id, today, price]
      )
    }

    res.json({ success: true })
  })
})

// Get historical portfolio value
app.get("/history", (req, res) => {
  db.all(`
    SELECT date, SUM(price) as total
    FROM price_history
    GROUP BY date
    ORDER BY date
  `, (err, rows) => {
    res.json(rows)
  })
})

app.listen(3000, () => {
  console.log("Server running on http://localhost:3000")
})
