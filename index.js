const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { MongoClient, ServerApiVersion } = require("mongodb");
require("dotenv").config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// JWT Verification Middleware
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ message: "Unauthorized access: No token provided" });
  }

  const token = authHeader.split(" ")[1];
  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res
        .status(401)
        .json({ message: "Unauthorized access: Invalid token" });
    }
    req.decoded = decoded;
    next();
  });
};

// Generate JWT Token
app.post("/jwt", (req, res) => {
  const user = req.body;
  if (!user || !user.email) {
    return res
      .status(400)
      .json({ message: "Email is required to generate token" });
  }
  const token = jwt.sign({ email: user.email }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
  res.status(200).json({ token });
});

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