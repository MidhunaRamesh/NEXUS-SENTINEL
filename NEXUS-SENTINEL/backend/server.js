
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const helmet = require("helmet");
const axios = require("axios");
const mongoose = require("mongoose");
const { createServer } = require("http");
const { Server } = require("socket.io");
const { randomUUID } = require("crypto");

dotenv.config();

const app = express();
const httpServer = createServer(app);

const PORT = process.env.PORT || 5000;
const AI_ENGINE_URL =
  process.env.AI_ENGINE_URL || "http://127.0.0.1:8000";
  const AI_ENGINE_SECRET = process.env.AI_ENGINE_SECRET;

const MONGODB_URI = process.env.MONGODB_URI;

app.use(helmet());

const allowedOrigins = [
  "http://localhost:5173",
  ...(process.env.FRONTEND_URL || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean)
];

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  }
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

const io = new Server(httpServer, {
  cors: corsOptions
});

// ==========================================
// MONGODB DATABASE MODELS
// ==========================================

const activitySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  message: { type: String, required: true },
  type: { type: String, default: "info" },
  timestamp: { type: String, required: true }
});

const approvalSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  title: String,
  orderId: String,
  recommendedAction: String,
  estimatedCost: Number,
  leadTimeDays: Number,
  status: String,
  createdAt: String,
  decisionAt: String,
  analysis: mongoose.Schema.Types.Mixed
});

const dashboardStateSchema = new mongoose.Schema({
  _id: { type: String, default: "main" },
  latestAnalysis: mongoose.Schema.Types.Mixed,
  totalDisruptionsAnalyzed: { type: Number, default: 0 }
});

const Activity =
  mongoose.models.Activity ||
  mongoose.model("Activity", activitySchema);

const Approval =
  mongoose.models.Approval ||
  mongoose.model("Approval", approvalSchema);

const DashboardState =
  mongoose.models.DashboardState ||
  mongoose.model("DashboardState", dashboardStateSchema);

// ==========================================
// IN-MEMORY CACHE
// ==========================================

let activities = [];
let approvals = [];
let latestAnalysis = null;
let totalDisruptionsAnalyzed = 0;

// ==========================================
// DATABASE INITIALIZATION
// ==========================================

async function connectDatabase() {
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is missing from backend .env");
  }

  await mongoose.connect(MONGODB_URI);

  console.log("MongoDB Atlas connected successfully.");

  activities = await Activity.find()
    .sort({ timestamp: -1 })
    .limit(30)
    .lean();

  approvals = await Approval.find()
    .sort({ createdAt: -1 })
    .lean();

  const savedState = await DashboardState.findById("main").lean();

  if (savedState) {
    latestAnalysis = savedState.latestAnalysis || null;
    totalDisruptionsAnalyzed =
      savedState.totalDisruptionsAnalyzed || 0;
  }

  console.log(`Restored ${activities.length} activities.`);
  console.log(`Restored ${approvals.length} Action Passports.`);
}

async function saveDashboardState() {
  await DashboardState.findByIdAndUpdate(
    "main",
    {
      $set: {
        latestAnalysis,
        totalDisruptionsAnalyzed
      }
    },
    {
      upsert: true,
      new: true
    }
  );
}

// ==========================================
// ACTIVITY LOGGER
// ==========================================

async function addActivity(message, type = "info") {
  const activity = {
    id: randomUUID(),
    message,
    type,
    timestamp: new Date().toISOString()
  };

  await Activity.create(activity);

  activities.unshift(activity);
  activities = activities.slice(0, 30);

  io.emit("activity", activity);

  return activity;
}

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "NEXUS SENTINEL Backend is running",
    database:
      mongoose.connection.readyState === 1
        ? "Connected"
        : "Disconnected",
    aiEngine: AI_ENGINE_URL
  });
});

// ==========================================
// DASHBOARD OVERVIEW
// ==========================================

app.get("/api/overview", (req, res) => {
  res.json({
    success: true,
    project: "NEXUS SENTINEL",
    status: "Operational",

    agents: [
      "Inventory Agent",
      "Procurement Agent",
      "Transport Agent",
      "Finance Agent",
      "Operations Agent"
    ],

    latestAnalysis,
    activities,
    approvals,

    metrics: {
      totalAgents: 5,

      pendingApprovals: approvals.filter(
        item => item.status === "PENDING"
      ).length,

      disruptionsAnalyzed: totalDisruptionsAnalyzed
    }
  });
});

// ==========================================
// AI DISRUPTION ANALYSIS
// ==========================================

app.post("/api/sentinel/disruptions", async (req, res) => {
  try {
    const delayDays = Number(req.body.delayDays ?? 3);
    const shortageKg = Number(req.body.shortageKg ?? 200);

    const orderId = String(
      req.body.orderId || "ORD-1042"
    ).trim();

    // Input validation
    if (
      !Number.isFinite(delayDays) ||
      delayDays < 0 ||
      delayDays > 30 ||
      !Number.isInteger(delayDays) ||
      !Number.isFinite(shortageKg) ||
      shortageKg < 0 ||
      shortageKg > 1000000 ||
      !orderId ||
      orderId.length > 50
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid disruption values."
      });
    }

    await addActivity(
      `Disruption detected for ${orderId}`,
      "warning"
    );

    // Send request to Python AI Engine
    const aiResponse = await axios.post(
      `${AI_ENGINE_URL}/analyze`,
      {
        delay_days: delayDays,
        shortage_kg: shortageKg,
        order_id: orderId
      },
      { timeout: 30000,
        headers: {
    "x-internal-secret": AI_ENGINE_SECRET
       }
    }
    );

    const analysis = aiResponse.data.analysis;

    if (!analysis || !Array.isArray(analysis.agents)) {
      throw new Error("Invalid AI engine response.");
    }

    // Update dashboard state
    latestAnalysis = analysis;
    totalDisruptionsAnalyzed += 1;

    await saveDashboardState();

    // Find specialist agents
    const financeAgent = analysis.agents.find(
      agent => agent.agent === "Finance Agent"
    );

    const procurementAgent = analysis.agents.find(
      agent => agent.agent === "Procurement Agent"
    );

    const recommendation = analysis.recommendation || {};

    // ==========================================
    // RECOVERY COORDINATOR VALIDATION
    // ==========================================

    const coordination = analysis.coordination;

    const coordinatorReady =
      coordination?.status === "READY_FOR_HUMAN_APPROVAL" &&
      coordination?.human_approval_required === true &&
      coordination?.external_action_executed === false;

    // ==========================================
    // SUPPLIER VALIDATION
    // ==========================================

    const supplierAvailable =
      Boolean(recommendation.supplier) &&
      recommendation.supplier !== "No suitable supplier" &&
      procurementAgent?.status !== "REVIEW";

    // ==========================================
    // FINANCIAL VALIDATION
    // ==========================================

    const withinBudget =
      financeAgent?.within_budget === true;

    // ==========================================
    // RECOMMENDATION VALIDATION
    // ==========================================

    const estimatedCost = Number(
      recommendation.estimated_cost
    );

    const validRecommendation =
      Number.isFinite(estimatedCost) &&
      estimatedCost > 0 &&
      supplierAvailable;

    await addActivity(
      "Five specialist agents completed disruption analysis",
      "success"
    );

    io.emit("analysis_updated", analysis);

    // ==========================================
    // ACTION PASSPORT SAFETY GATE
    // ==========================================

    if (
      !coordinatorReady ||
      !withinBudget ||
      !validRecommendation
    ) {
      let reason;

      if (!coordinatorReady) {
        reason =
          coordination?.blockers?.join(" ") ||
          coordination?.summary ||
          "Recovery Coordinator validation failed. Manual review required.";
      } else if (!supplierAvailable) {
        reason =
          "No suitable supplier available. Procurement review required.";
      } else if (!withinBudget) {
        reason =
          "Budget threshold exceeded. Financial review required.";
      } else {
        reason =
          "Recommendation validation failed. Manual review required.";
      }

      await addActivity(reason, "warning");

      return res.status(200).json({
        success: true,
        message: reason,
        analysis,

        actionPassport: null,

        requiresFinancialReview: !withinBudget,
        requiresProcurementReview: !supplierAvailable,
        requiresCoordinationReview: !coordinatorReady,

        approvalBlocked: true,
        coordinatorStatus: coordination?.status || "MISSING"
      });
    }

    // ==========================================
    // CREATE ACTION PASSPORT
    // ==========================================

    const actionPassport = {
      id: randomUUID(),
      title: "Manufacturing Supply Recovery",
      orderId,

      recommendedAction:
        `Evaluate procurement from ${recommendation.supplier}`,

      estimatedCost: estimatedCost,
      leadTimeDays: recommendation.lead_time_days,

      status: "PENDING",
      createdAt: new Date().toISOString(),

      analysis
    };

    // Save Action Passport permanently
    await Approval.create(actionPassport);

    approvals.unshift(actionPassport);

    await addActivity(
      "Recovery recommendation submitted for human approval",
      "warning"
    );

    io.emit("approval_updated", actionPassport);

    return res.json({
      success: true,
      message: "Disruption analyzed successfully",

      analysis,
      actionPassport,

      requiresFinancialReview: false,
      requiresProcurementReview: false,
      requiresCoordinationReview: false,

      approvalBlocked: false,
      coordinatorStatus: coordination.status
    });

  } catch (error) {
    console.error(
      "Disruption analysis error:",
      error.response?.data || error.message
    );

    return res.status(error.response ? 502 : 500).json({
      success: false,
      message: "Disruption analysis or database operation failed.",
      details: error.response?.data || error.message
    });
  }
});

// ==========================================
// HUMAN APPROVAL / REJECTION
// ==========================================

app.post("/api/approvals/:id/decision", async (req, res) => {
  try {
    const { decision } = req.body;

    if (!["approve", "reject"].includes(decision)) {
      return res.status(400).json({
        success: false,
        message: "Decision must be approve or reject."
      });
    }

    const passport = approvals.find(
      item => item.id === req.params.id
    );

    if (!passport) {
      return res.status(404).json({
        success: false,
        message: "Action Passport not found."
      });
    }

    if (passport.status !== "PENDING") {
      return res.status(409).json({
        success: false,
        message: "This action has already been decided."
      });
    }

    // Recheck financial safety
    const financeAgent = passport.analysis?.agents?.find(
      agent => agent.agent === "Finance Agent"
    );

    // Recheck Recovery Coordinator safety
    const coordination = passport.analysis?.coordination;

    const coordinatorReady =
      coordination?.status === "READY_FOR_HUMAN_APPROVAL" &&
      coordination?.human_approval_required === true &&
      coordination?.external_action_executed === false;

    // Approval must pass both safety checks
    if (decision === "approve") {
      if (!coordinatorReady) {
        return res.status(403).json({
          success: false,
          message:
            "Approval blocked: Recovery Coordinator has not authorized this recommendation.",
          coordinatorStatus: coordination?.status || "MISSING",
          blockers: coordination?.blockers || []
        });
      }

      if (financeAgent?.within_budget !== true) {
        return res.status(403).json({
          success: false,
          message: "Approval blocked: financial review is required."
        });
      }
    }

    const updatedStatus =
      decision === "approve" ? "APPROVED" : "REJECTED";

    const decisionAt = new Date().toISOString();

    // Update MongoDB
    const updatedDocument = await Approval.findOneAndUpdate(
      {
        id: req.params.id,
        status: "PENDING"
      },
      {
        $set: {
          status: updatedStatus,
          decisionAt
        }
      },
      {
        new: true
      }
    );

    if (!updatedDocument) {
      return res.status(409).json({
        success: false,
        message: "This action has already been decided."
      });
    }

    const updatedPassport = updatedDocument.toObject();

    // Update in-memory cache
    approvals = approvals.map(item =>
      item.id === req.params.id ? updatedPassport : item
    );

    await addActivity(
      `Recovery action ${decision}d for ${updatedPassport.orderId}`,
      decision === "approve" ? "success" : "warning"
    );

    io.emit("approval_updated", updatedPassport);

    return res.json({
      success: true,
      message: `Recovery action ${decision}d.`,
      approval: updatedPassport
    });

  } catch (error) {
    console.error("Approval error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Could not update the approval.",
      details: error.message
    });
  }
});

// ==========================================
// RESET DEMO DATA
// ==========================================

app.post("/api/sentinel/reset", async (req, res) => {
  try {
    await Activity.deleteMany({});
    await Approval.deleteMany({});
    await DashboardState.deleteMany({});

    activities = [];
    approvals = [];
    latestAnalysis = null;
    totalDisruptionsAnalyzed = 0;

    await addActivity("Demo environment reset", "info");

    io.emit("dashboard_reset");

    return res.json({
      success: true,
      message: "Demo state reset successfully."
    });

  } catch (error) {
    console.error("Reset error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Could not reset demo data.",
      details: error.message
    });
  }
});

// ==========================================
// SOCKET.IO CONNECTION
// ==========================================

io.on("connection", socket => {
  console.log("Frontend connected:", socket.id);

  socket.emit("initial_state", {
    activities,
    approvals,
    latestAnalysis
  });

  socket.on("disconnect", () => {
    console.log("Frontend disconnected:", socket.id);
  });
});

// ==========================================
// START SERVER AFTER DATABASE CONNECTION
// ==========================================

async function startServer() {
  try {
    await connectDatabase();

    httpServer.listen(PORT, () => {
      console.log("------------------------------------");
      console.log("NEXUS SENTINEL BACKEND");
      console.log("------------------------------------");
      console.log(`Backend: http://localhost:${PORT}`);
      console.log(`AI Engine: ${AI_ENGINE_URL}`);
      console.log("MongoDB: Connected");
      console.log("Socket.IO: Ready");
      console.log("------------------------------------");
    });

  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
