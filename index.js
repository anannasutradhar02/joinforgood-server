import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import { MongoClient, ServerApiVersion, ObjectId } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const app = express();
// Backend server port 5000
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

// Root Route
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

// GET /events -> Upcoming events with search (?search=) and type filter (?type=), plus ?recent=true&limit=6
app.get("/events", async (req, res) => {
  try {
    await connectDB();
    const today = new Date().toISOString().split("T")[0];
    const { search, type, recent, limit } = req.query;

    const query = { eventDate: { $gte: today } };

    if (type && type !== "All") {
      query.eventType = type;
    }

    if (search && search.trim() !== "") {
      query.title = { $regex: search.trim(), $options: "i" };
    }

    let cursor = eventsCollection.find(query).sort({ eventDate: 1 });

    if (req.query.recent === "true" || req.query.limit) {
      const limitNum = parseInt(req.query.limit, 10) || 6;
      cursor = cursor.limit(limitNum);
    }

    const events = await cursor.toArray();
    res.status(200).json(events);
  } catch (error) {
    console.error("Error fetching events:", error);
    res.status(500).json({ message: "Failed to fetch events" });
  }
});

// GET /events/:id -> Single event details (Public)
app.get("/events/:id", async (req, res) => {
  try {
    await connectDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID format" });
    }

    const event = await eventsCollection.findOne({ _id: new ObjectId(id) });
    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    res.status(200).json(event);
  } catch (error) {
    console.error("Error fetching event details:", error);
    res.status(500).json({ message: "Failed to fetch event details" });
  }
});

// POST /events -> Create a new event (Protected)
app.post("/events", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const newEvent = req.body;

    const today = new Date().toISOString().split("T")[0];
    if (!newEvent.eventDate || newEvent.eventDate < today) {
      return res
        .status(400)
        .json({ message: "Event date must be today or a future date" });
    }

    newEvent.creatorEmail = req.decoded.email;
    newEvent.createdAt = new Date();

    const result = await eventsCollection.insertOne(newEvent);
    res.status(201).json(result);
  } catch (error) {
    console.error("Error creating event:", error);
    res.status(500).json({ message: "Failed to create event" });
  }
});

// POST /joined-events -> Join an event (Protected)
app.post("/joined-events", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const joinData = req.body;
    const userEmail = req.decoded.email;

    const alreadyJoined = await joinedEventsCollection.findOne({
      eventId: joinData.eventId,
      userEmail: userEmail,
    });

    if (alreadyJoined) {
      return res
        .status(400)
        .json({ message: "You have already joined this event" });
    }

    joinData.userEmail = userEmail;
    joinData.joinedAt = new Date();

    const result = await joinedEventsCollection.insertOne(joinData);
    res.status(201).json(result);
  } catch (error) {
    console.error("Error joining event:", error);
    res.status(500).json({ message: "Failed to join event" });
  }
});

// GET /joined-events -> Get events joined by logged-in user, sorted by date (Protected)
app.get("/joined-events", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const userEmail = req.decoded.email;

    const joinedEvents = await joinedEventsCollection
      .find({ userEmail: userEmail })
      .sort({ eventDate: 1 })
      .toArray();

    res.status(200).json(joinedEvents);
  } catch (error) {
    console.error("Error fetching joined events:", error);
    res.status(500).json({ message: "Failed to fetch joined events" });
  }
});

// DELETE /joined-events/:id -> Leave a joined event (Protected)
app.delete("/joined-events/:id", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const { id } = req.params;
    const userEmail = String(req.decoded?.email || "").trim().toLowerCase();

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid joined event ID format" });
    }

    const objectId = new ObjectId(id);
    const existingDoc = await joinedEventsCollection.findOne({ _id: objectId });

    if (!existingDoc) {
      return res.status(404).json({ message: "Joined event record not found" });
    }

    const docEmail = String(existingDoc.userEmail || "").trim().toLowerCase();
    if (docEmail && userEmail && docEmail !== userEmail) {
      return res
        .status(403)
        .json({ message: "You are not authorized to leave this event" });
    }

    const result = await joinedEventsCollection.deleteOne({ _id: objectId });

    if (result.deletedCount === 0) {
      return res
        .status(404)
        .json({ message: "Joined event record not found" });
    }

    res.status(200).json({
      deletedCount: result.deletedCount,
      message: "Left event successfully",
    });
  } catch (error) {
    console.error("Error leaving event:", error);
    res.status(500).json({ message: "Failed to leave event" });
  }
});

// GET /my-events -> Get events created by the logged-in user (Protected)
app.get("/my-events", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const userEmail = req.decoded.email;

    const myEvents = await eventsCollection
      .find({ creatorEmail: userEmail })
      .sort({ eventDate: 1 })
      .toArray();

    res.status(200).json(myEvents);
  } catch (error) {
    console.error("Error fetching user events:", error);
    res.status(500).json({ message: "Failed to fetch your events" });
  }
});

// PUT /events/:id -> Update own event (Protected)
app.put("/events/:id", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const { id } = req.params;
    const updatedData = req.body;
    const userEmail = req.decoded.email;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID format" });
    }

    const today = new Date().toISOString().split("T")[0];
    if (updatedData.eventDate && updatedData.eventDate < today) {
      return res
        .status(400)
        .json({ message: "Event date must be today or a future date" });
    }

    delete updatedData._id;

    const result = await eventsCollection.updateOne(
      { _id: new ObjectId(id), creatorEmail: userEmail },
      { $set: updatedData }
    );

    if (result.matchedCount === 0) {
      return res
        .status(403)
        .json({ message: "Event not found or you are not authorized to edit it" });
    }

    res.status(200).json(result);
  } catch (error) {
    console.error("Error updating event:", error);
    res.status(500).json({ message: "Failed to update event" });
  }
});

// DELETE /events/:id -> Delete own event (Protected)
app.delete("/events/:id", verifyToken, async (req, res) => {
  try {
    await connectDB();
    const { id } = req.params;
    const userEmail = req.decoded.email;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID format" });
    }

    const result = await eventsCollection.deleteOne({
      _id: new ObjectId(id),
      creatorEmail: userEmail,
    });

    if (result.deletedCount === 0) {
      return res
        .status(403)
        .json({ message: "Event not found or you are not authorized to delete it" });
    }

    res.status(200).json(result);
  } catch (error) {
    console.error("Error deleting event:", error);
    res.status(500).json({ message: "Failed to delete event" });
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

export default app;