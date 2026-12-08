# NEXUS SENTINEL
### AI-Powered Multi-Agent Enterprise Operations & Supply Chain Recovery Platform

**NEXUS SENTINEL** is an AI-powered enterprise operations platform designed to detect supply-chain disruptions, analyze operational risks, coordinate specialist AI agents, and recommend recovery strategies through a human-in-the-loop approval system.

The platform combines multi-agent intelligence, AI-driven decision support, financial governance, and real-time monitoring to help organizations respond to operational disruptions more effectively.

---

## 1. Problem Statement

Modern supply chains face disruptions such as:
- Supplier delays
- Raw material shortages
- Transportation problems
- Production interruptions
- Budget constraints
- Customer delivery risks

Traditional systems often require manual coordination across departments, resulting in delayed decisions and fragmented information.

NEXUS SENTINEL addresses these challenges through coordinated AI agents that analyze disruptions and generate explainable recovery recommendations.

## 2. Key Features

- **Multi-Agent Intelligence:** Five specialist agents analyze different operational dimensions.
- **AI Recovery Coordinator:** Combines agent outputs into a coordinated recovery plan.
- **Disruption Simulation:** Allows users to simulate supplier delays and material shortages.
- **Supplier Recommendation:** Evaluates alternative suppliers based on cost, lead time, capacity, reliability, and quality.
- **Financial Governance:** Checks estimated procurement costs against a configured budget.
- **Human-in-the-Loop Approval:** Requires human approval or rejection before any external business action.
- **Action Passport:** Maintains approval records and decision history.
- **Real-Time Dashboard:** Displays operational status, agent results, and activity updates.
- **Persistent Storage:** Uses MongoDB Atlas to retain activity and approval records.
- **Risk-Based Blocking:** Prevents recommendations from entering the approval workflow when coordinator or validation checks fail.

## 3. Multi-Agent Architecture

The platform uses five specialist AI agents.

| Agent | Responsibility |
|---|---|
| Inventory Agent | Detects raw material shortages and inventory risks |
| Procurement Agent | Evaluates suppliers and recommends procurement options |
| Transport Agent | Plans alternative transportation and delivery routes |
| Finance Agent | Evaluates estimated recovery costs and budget constraints |
| Operations Agent | Analyzes production impact and recovery timelines |

### Recovery Coordinator

The NEXUS Recovery Coordinator combines the outputs of all five agents.

It validates the recovery recommendation and determines whether it is ready for human approval or must be blocked.

**Coordinator outcomes:**
- `READY_FOR_HUMAN_APPROVAL`
- `BLOCKED`

The coordinator does not independently authorize or execute purchases.

## 4. System Architecture

```text
              USER
               |
               v
       REACT FRONTEND
       Operations Dashboard
               |
               v
       NODE.JS BACKEND
       Express + Socket.IO
               |
        +------+------+
        |             |
        v             v
   PYTHON AI       MONGODB
     ENGINE         ATLAS
        |
        v
   SPECIALIST AGENTS
        |
   +----+----+----+----+----+
   |    |    |    |    |    |
   v    v    v    v    v    v
  INV  PROC TRANS FIN OPS COORD
        |
        v
  RECOVERY COORDINATOR
        |
        v
   VALIDATION CHECKS
        |
    +---+---+
    |       |
    v       v
  BLOCKED  HUMAN
           APPROVAL
              |
        +-----+-----+
        |           |
        v           v
      APPROVE     REJECT
```

## 5. Technology Stack

### Frontend
- React.js
- Vite
- JavaScript
- CSS
- Socket.IO Client

### Backend
- Node.js
- Express.js
- Socket.IO
- Mongoose
- REST APIs

### AI Engine
- Python
- FastAPI
- NetworkX
- Groq API

### Database
- MongoDB Atlas

### Development Tools
- Visual Studio Code
- Git
- GitHub
- Postman

## 6. Example Scenario

**Scenario: Manufacturing Supply Disruption**

Input:
- Order ID: `ORD-1048`
- Supplier delay: 3 days
- Material shortage: 200 kg

AI analysis:
1. Inventory Agent detects a 200 kg shortage.
2. Procurement Agent recommends Vertex Metals.
3. Transport Agent prepares an alternative transportation plan.
4. Finance Agent verifies the estimated cost of ₹96,000.
5. Operations Agent estimates the recovery timeline.
6. Recovery Coordinator validates the combined recovery plan.

Result:

```text
Coordinator Status:
READY_FOR_HUMAN_APPROVAL

Recommended Supplier:
Vertex Metals

Estimated Cost:
₹96,000

Configured Budget:
₹1,00,000

Human Approval Required:
YES

External Action Executed:
NO
```

The recommendation is submitted to the Action Passport for a human decision.

## 7. Governance and Safety

NEXUS SENTINEL follows a human-in-the-loop decision model.

- AI agents analyze and recommend.
- The Recovery Coordinator validates.
- The backend applies approval safeguards.
- A human approves or rejects the recommendation.
- Approval decisions are stored in MongoDB.
- No real supplier purchase or external transaction is executed by the prototype.

This approach keeps business-critical decisions under human control.

## 8. Project Structure

```text
NEXUS-SENTINEL/
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   └── App.css
│   └── package.json
│
├── backend/
│   ├── server.js
│   ├── package.json
│   └── .env
│
├── ai-engine/
│   ├── app/
│   │   └── main.py
│   └── requirements.txt
│
└── README.md
```

*Additional files and folders may exist in your working project.*

## 9. Installation and Execution

### Prerequisites
- Node.js and npm
- Python 3
- MongoDB Atlas account
- Groq API key

### Step 1: Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd NEXUS-SENTINEL
```

### Step 2: Start the AI Engine

```bash
cd ai-engine
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

### Step 3: Start the Backend

Open a separate terminal:

```bash
cd backend
npm install
npm run dev
```

### Step 4: Start the Frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open:

```text
http://localhost:5173
```

### Environment Configuration

Configure the required environment variables locally.

**Backend `.env`:**
```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
AI_ENGINE_URL=http://127.0.0.1:8000
```

**AI Engine environment:**
```env
GROQ_API_KEY=your_groq_api_key
```

Never commit API keys, passwords, or database credentials to GitHub.

## 10. Testing and Validation

The following tests were successfully completed in the local development environment:

| Test Case | Result |
|---|---|
| MongoDB Atlas connection | PASSED |
| Five-agent disruption analysis | PASSED |
| Recovery Coordinator validation | PASSED |
| Blocked recovery scenario | PASSED |
| Successful recovery recommendation | PASSED |
| Human approval workflow | PASSED |
| Human rejection workflow | PASSED |
| Frontend refresh persistence | PASSED |
| Backend restart persistence | PASSED |
| Activity history persistence | PASSED |

## 11. Future Enhancements

- Live supplier and logistics API integration
- Predictive inventory forecasting
- Real-time supply-chain event monitoring
- Advanced graph-based dependency analysis
- Role-based access control
- Audit logs and approval authorization
- Cloud deployment and scalable infrastructure
- Advanced explainable AI dashboards

## 12. Project Objective

The objective of NEXUS SENTINEL is to demonstrate how coordinated AI agents can improve enterprise operational decision-making while maintaining transparency, financial safeguards, and human control.

---

**NEXUS SENTINEL**

*Detect. Analyze. Coordinate. Recover. Govern.*

**AI-powered enterprise resilience through multi-agent intelligence.**