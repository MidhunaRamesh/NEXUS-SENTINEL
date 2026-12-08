import os
import secrets
import networkx as nx

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from groq import Groq

load_dotenv()

# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title="NEXUS SENTINEL AI Engine",
    description="Autonomous Enterprise Operations Intelligence",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5000"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==========================================
# GROQ CONFIGURATION
# ==========================================

api_key = os.getenv("GROQ_API_KEY")

groq_client = (
    Groq(api_key=api_key)
    if api_key
    else None
)

# ==========================================
# ENTERPRISE DEPENDENCY GRAPH
# ==========================================

G = nx.DiGraph()

G.add_edges_from([
    ("SUPPLIER", "RAW_MATERIAL"),
    ("RAW_MATERIAL", "WAREHOUSE"),
    ("WAREHOUSE", "PRODUCTION"),
    ("PRODUCTION", "CUSTOMER_ORDER"),
    ("CUSTOMER_ORDER", "CUSTOMER_DEADLINE"),
    ("CUSTOMER_ORDER", "REVENUE")
])

# ==========================================
# REQUEST MODEL
# ==========================================

class DisruptionRequest(BaseModel):

    delay_days: int = Field(
        default=3,
        ge=0,
        le=30
    )

    shortage_kg: float = Field(
        default=200,
        ge=0,
        le=1000000
    )

    order_id: str = Field(
        default="ORD-1042",
        min_length=1,
        max_length=50
    )


# ==========================================
# 1. INVENTORY AGENT
# ==========================================

def inventory_agent(shortage):

    return {
        "agent": "Inventory Agent",

        "status": (
            "ALERT"
            if shortage > 0
            else "NORMAL"
        ),

        "shortage_kg": shortage,

        "message": (
            f"Detected {shortage} kg raw material shortage."
            if shortage > 0
            else "Inventory levels are sufficient."
        )
    }


# ==========================================
# 2. PROCUREMENT AGENT
# ==========================================

def procurement_agent(shortage):

    suppliers = [
        {
            "name": "Vertex Metals",
            "price": 480,
            "delivery_days": 2,
            "capacity": 500,
            "reliability": 96,
            "quality": 98
        },
        {
            "name": "Nova Steelworks",
            "price": 430,
            "delivery_days": 5,
            "capacity": 700,
            "reliability": 91,
            "quality": 95
        },
        {
            "name": "Apex Alternate",
            "price": 455,
            "delivery_days": 3,
            "capacity": 300,
            "reliability": 93,
            "quality": 96
        }
    ]

    for supplier in suppliers:

        delivery_score = max(
            0,
            100 - supplier["delivery_days"] * 15
        )

        cost_score = max(
            0,
            100 - (supplier["price"] - 400) / 2
        )

        supplier["score"] = round(
            delivery_score * 0.35
            + cost_score * 0.30
            + supplier["reliability"] * 0.20
            + supplier["quality"] * 0.15,
            2
        )

        supplier["can_fulfill"] = (
            supplier["capacity"] >= shortage
        )

    eligible_suppliers = [
        supplier
        for supplier in suppliers
        if supplier["can_fulfill"]
    ]

    eligible_suppliers.sort(
        key=lambda item: item["score"],
        reverse=True
    )

    if not eligible_suppliers:

        return {
            "agent": "Procurement Agent",
            "status": "REVIEW",
            "recommended_supplier": None,
            "recommended_price": None,
            "lead_time_days": None,
            "suppliers": suppliers,
            "message": (
                "No available supplier can fulfill "
                "the requested material shortage."
            )
        }

    recommended = eligible_suppliers[0]

    return {
        "agent": "Procurement Agent",
        "status": "ANALYZED",

        "recommended_supplier": recommended["name"],

        "recommended_price": recommended["price"],

        "lead_time_days": recommended["delivery_days"],

        "suppliers": suppliers,

        "message": (
            f"{recommended['name']} selected based on "
            "delivery, cost, reliability and quality."
        )
    }


# ==========================================
# 3. TRANSPORT AGENT
# ==========================================

def transport_agent(delay_days):

    return {
        "agent": "Transport Agent",

        "status": "PLANNED",

        "vehicle": "Truck T-02",

        "delay_days": delay_days,

        "message": (
            "Alternative transportation plan prepared."
        )
    }


# ==========================================
# 4. FINANCE AGENT
# ==========================================

def finance_agent(shortage, supplier_price):

    estimated_cost = round(
        shortage * supplier_price,
        2
    )

    budget = 100000

    within_budget = (
        estimated_cost <= budget
    )

    return {
        "agent": "Finance Agent",

        "status": (
            "APPROVED"
            if within_budget
            else "REVIEW"
        ),

        "estimated_cost": estimated_cost,

        "available_budget": budget,

        "within_budget": within_budget,

        "currency": "INR",

        "message": (
            "Estimated procurement cost is within budget."
            if within_budget
            else "Estimated procurement cost exceeds the available budget."
        )
    }


# ==========================================
# 5. OPERATIONS AGENT
# ==========================================

def operations_agent(delay_days):

    production_days = 3

    return {
        "agent": "Operations Agent",

        "status": (
            "IMPACT_DETECTED"
            if delay_days > 0
            else "NORMAL"
        ),

        "production_days": production_days,

        "estimated_total_days": (
            delay_days + production_days
        ),

        "message": (
            "Production schedule impact calculated."
        )
    }


# ==========================================
# 6. RECOVERY COORDINATION ENGINE
# ==========================================

def coordinate_recovery(
    inventory,
    procurement,
    transport,
    finance,
    operations,
    recommendation
):

    supplier = recommendation.get("supplier")

    estimated_cost = recommendation.get(
        "estimated_cost",
        0
    )

    supplier_available = (
        bool(supplier)
        and supplier != "No suitable supplier"
        and procurement.get("status") != "REVIEW"
    )

    within_budget = (
        finance is not None
        and finance.get("within_budget") is True
    )

    blockers = []

    if not supplier_available:
        blockers.append(
            "No suitable supplier available."
        )

    if not within_budget:
        blockers.append(
            "Financial approval required."
        )

    # Inventory decision
    if inventory.get("shortage_kg", 0) > 0:

        inventory_decision = (
            f"Material shortage of "
            f"{inventory['shortage_kg']} kg detected."
        )

    else:

        inventory_decision = (
            "Inventory levels are sufficient."
        )

    # Procurement decision
    if supplier_available:

        procurement_decision = (
            f"Evaluate supplier: {supplier}."
        )

    else:

        procurement_decision = (
            "Find an alternative supplier."
        )

    # Transport decision
    transport_decision = (
        f"Review transportation plan for "
        f"{transport.get('delay_days', 0)} day(s) delay "
        f"using {transport.get('vehicle', 'unassigned vehicle')}."
    )

    # Finance decision
    if within_budget:

        finance_decision = (
            f"Estimated cost ₹{estimated_cost:,.2f} "
            "is within budget."
        )

    else:

        finance_decision = (
            "Financial validation failed. Manual review required."
        )

    # Operations decision
    operations_decision = (
        f"Estimated recovery timeline: "
        f"{operations.get('estimated_total_days')} days."
    )

    recovery_steps = [

        {
            "agent": "Inventory Agent",
            "decision": inventory_decision
        },

        {
            "agent": "Procurement Agent",
            "decision": procurement_decision
        },

        {
            "agent": "Transport Agent",
            "decision": transport_decision
        },

        {
            "agent": "Finance Agent",
            "decision": finance_decision
        },

        {
            "agent": "Operations Agent",
            "decision": operations_decision
        }

    ]

    ready_for_approval = (
        supplier_available
        and within_budget
    )

    return {

        "coordinator": "NEXUS Recovery Coordinator",

        "status": (
            "READY_FOR_HUMAN_APPROVAL"
            if ready_for_approval
            else "BLOCKED"
        ),

        "human_approval_required": True,

        "external_action_executed": False,

        "recovery_steps": recovery_steps,

        "blockers": blockers,

        "summary": (
            "Recovery recommendation prepared for human approval."
            if ready_for_approval
            else "Recovery recommendation blocked pending review."
        )

    }


# ==========================================
# SUPPLY-CHAIN RIPPLE EFFECT
# ==========================================

def ripple_effect():

    paths = list(
        nx.all_simple_paths(
            G,
            source="SUPPLIER",
            target="CUSTOMER_DEADLINE"
        )
    )

    return {

        "affected_nodes": list(
            nx.descendants(G, "SUPPLIER")
        ),

        "dependency_paths": paths

    }


# ==========================================
# GROQ EXPLANATION ENGINE
# ==========================================

def generate_explanation(analysis):

    if not groq_client:

        return (
            "The five specialist agents identified a potential "
            "supply-chain disruption. The Recovery Coordinator "
            "combined their decisions into a recovery plan. "
            "Review the recommended supplier, delivery time, "
            "financial impact and operational plan before "
            "approving the recovery action."
        )

    try:

        response = groq_client.chat.completions.create(

            model="openai/gpt-oss-120b",

            messages=[

                {
                    "role": "system",

                    "content": (
                        "You are NEXUS SENTINEL, an enterprise "
                        "operations intelligence assistant. "

                        "Explain the disruption, specialist "
                        "agent decisions and coordinated recovery "
                        "recommendation clearly and concisely. "

                        "All financial amounts are in Indian "
                        "Rupees (INR). Always use ₹ for currency. "

                        "Use only the supplier, cost, delivery "
                        "and agent information supplied in the "
                        "analysis. "

                        "Do not invent facts. "

                        "Never claim that a real purchase, "
                        "payment or external action has been executed. "

                        "Mention important risks and mandatory "
                        "human approval."
                    )
                },

                {
                    "role": "user",
                    "content": str(analysis)
                }

            ],

            temperature=0.3,

            max_tokens=500

        )

        return response.choices[0].message.content

    except Exception as error:

        return (
            f"AI explanation unavailable: {str(error)}"
        )


# ==========================================
# API: HOME
# ==========================================

@app.get("/")
def home():

    return {

        "success": True,

        "message": (
            "NEXUS SENTINEL AI Engine is running"
        ),

        "version": "2.0.0"

    }


# ==========================================
# API: HEALTH CHECK
# ==========================================

@app.get("/health")
def health():

    return {

        "success": True,

        "service": "AI Engine",

        "version": "2.0.0",

        "groq_configured": bool(api_key),

        "coordinator_enabled": True,

        "specialist_agents": 5

    }


# ==========================================
# API: DISRUPTION ANALYSIS
# ==========================================

@app.post("/analyze")
def analyze_disruption(
    request: DisruptionRequest,
    x_internal_secret: str | None = Header(default=None)
):

    expected_secret = os.getenv("AI_ENGINE_SECRET")

    if not expected_secret:
        raise HTTPException(
            status_code=503,
            detail="AI Engine authentication is not configured."
        )

    if (
        not x_internal_secret
        or not secrets.compare_digest(
            x_internal_secret,
            expected_secret
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized AI Engine request."
        )

    # --------------------------------------
    # STEP 1: SPECIALIST AGENT EXECUTION
    # --------------------------------------

    inventory = inventory_agent(
        request.shortage_kg
    )

    procurement = procurement_agent(
        request.shortage_kg
    )

    transport = transport_agent(
        request.delay_days
    )

    operations = operations_agent(
        request.delay_days
    )

    # --------------------------------------
    # STEP 2: HANDLE SUPPLIER UNAVAILABLE
    # --------------------------------------

    if not procurement["recommended_supplier"]:

        finance = None

        recommendation = {

            "supplier": "No suitable supplier",

            "estimated_cost": 0,

            "lead_time_days": None,

            "estimated_completion_days": (
                operations["estimated_total_days"]
            )

        }

        coordination = coordinate_recovery(

            inventory,
            procurement,
            transport,
            finance,
            operations,
            recommendation

        )

        analysis = {

            "order_id": request.order_id,

            "agents": [

                inventory,
                procurement,
                transport,

                {
                    "agent": "Finance Agent",

                    "status": "REVIEW",

                    "message": (
                        "Cannot estimate a feasible "
                        "procurement cost without "
                        "a suitable supplier."
                    )
                },

                operations

            ],

            "ripple_effect": ripple_effect(),

            "recommendation": recommendation,

            "coordination": coordination,

            "requires_human_review": True

        }

        analysis["explanation"] = (
            generate_explanation(analysis)
        )

        return {

            "success": True,

            "analysis": analysis

        }

    # --------------------------------------
    # STEP 3: FINANCE AGENT EXECUTION
    # --------------------------------------

    finance = finance_agent(

        request.shortage_kg,

        procurement["recommended_price"]

    )

    # --------------------------------------
    # STEP 4: BUILD RECOMMENDATION
    # --------------------------------------

    recommendation = {

        "supplier": procurement["recommended_supplier"],

        "estimated_cost": finance["estimated_cost"],

        "lead_time_days": procurement["lead_time_days"],

        "estimated_completion_days": (
            operations["estimated_total_days"]
        )

    }

    # --------------------------------------
    # STEP 5: RECOVERY COORDINATION
    # --------------------------------------

    coordination = coordinate_recovery(

        inventory,
        procurement,
        transport,
        finance,
        operations,
        recommendation

    )

    # --------------------------------------
    # STEP 6: BUILD FINAL ANALYSIS
    # --------------------------------------

    analysis = {

        "order_id": request.order_id,

        "agents": [

            inventory,
            procurement,
            transport,
            finance,
            operations

        ],

        "ripple_effect": ripple_effect(),

        "recommendation": recommendation,

        "coordination": coordination,

        "requires_human_review": True

    }

    # --------------------------------------
    # STEP 7: GROQ EXPLANATION
    # --------------------------------------

    analysis["explanation"] = (
        generate_explanation(analysis)
    )

    return {

        "success": True,

        "analysis": analysis

    }
