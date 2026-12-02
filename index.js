const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion } = require("mongodb");
require("dotenv").config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const uri = process.env.MONGODB_URI;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

let db;
let eventsCollection;
let joinedEventsCollection;

async function connectDB() {
  if (db) return;
  await client.connect();
  db = client.db("joinForGoodDB");
  eventsCollection = db.collection("events");
  joinedEventsCollection = db.collection("joinedEvents");
  console.log("Connected to MongoDB Atlas!");
}

app.get("/", async (req, res) => {
  try {
    await connectDB();
    res.status(200).json({
      message: "JoinForGood server is running and connected to MongoDB",
    });
  } catch (error) {
    console.error("Database connection error:", error);
    res.status(500).json({ error: "Failed to connect to database" });
  }
});

connectDB()
  .then(() => {
    app.listen(port, () => {
      console.log(`JoinForGood server listening on port ${port}`);
    });
  })
  .catch((err) => {
    console.error("Startup DB error:", err);
  });