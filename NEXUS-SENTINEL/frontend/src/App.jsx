
import { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import './App.css'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000'

const DEFAULT_AGENTS = [
  'Inventory Agent',
  'Procurement Agent',
  'Transport Agent',
  'Finance Agent',
  'Operations Agent',
]

function formatCurrency(value) {
  const number = Number(value)

  if (!Number.isFinite(number)) return '—'

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(number)
}

function readable(value) {
  if (value === null || value === undefined || value === '') {
    return 'No data available'
  }

  if (typeof value === 'string') return value

  return JSON.stringify(value, null, 2)
}

function getAgentName(agent) {
  return String(
    agent?.agent ||
    agent?.name ||
    agent?.agent_name ||
    ''
  ).toLowerCase()
}

function getAgentDecision(agent, recommendation) {
  if (!agent) {
    return {
      status: 'WAITING',
      detail: 'No decision data received from this agent.',
    }
  }

  const name = getAgentName(agent)

  const status = String(
    agent.status || agent.decision || 'ANALYZED'
  ).toUpperCase()

  let detail =
    agent.message ||
    agent.explanation ||
    agent.reason ||
    'Agent analysis completed.'

  if (name.includes('inventory')) {
    detail =
      agent.message ||
      `Material shortage detected: ${
        agent.shortage_kg ??
        agent.shortageKg ??
        'See analysis'
      } kg.`
  }

  if (name.includes('procurement')) {
    detail =
      `Recommended supplier: ${
        agent.recommended_supplier ||
        recommendation.supplier ||
        'Not available'
      }. Lead time: ${
        agent.lead_time_days ??
        recommendation.lead_time_days ??
        '—'
      } days.`
  }

  if (name.includes('finance')) {
    detail =
      agent.within_budget === false || status === 'REVIEW'
        ? `Financial review required. Estimated cost: ${formatCurrency(
            agent.estimated_cost
          )}.`
        : `Budget assessment completed. Estimated cost: ${formatCurrency(
            agent.estimated_cost
          )}.`
  }

  if (name.includes('transport')) {
    detail =
      agent.message ||
      `Evaluated transportation impact for a ${
        agent.delay_days ?? '—'
      }-day supplier delay.`
  }

  if (name.includes('operations')) {
    detail =
      agent.message ||
      `Estimated operational completion time: ${
        agent.estimated_total_days ?? '—'
      } days.`
  }

  return { status, detail }
}

function App() {
  const [overview, setOverview] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [activities, setActivities] = useState([])
  const [approvals, setApprovals] = useState([])

  const [delayDays, setDelayDays] = useState(3)
  const [shortageKg, setShortageKg] = useState(200)
  const [orderId, setOrderId] = useState('ORD-1047')

  const [loading, setLoading] = useState(false)
  const [busyApproval, setBusyApproval] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)

  // ==========================================
  // LOAD DASHBOARD DATA
  // ==========================================

  const loadOverview = useCallback(async () => {
    try {
      const response = await fetch(`${API}/api/overview`)

      if (!response.ok) {
        throw new Error('Could not load dashboard data')
      }

      const data = await response.json()

      setOverview(data)
      setAnalysis(data.latestAnalysis || null)
      setActivities(data.activities || [])
      setApprovals(data.approvals || [])
      setError('')
    } catch (err) {
      setError(
        `${err.message}. Check that the backend is running on port 5000.`
      )
    }
  }, [])

  // ==========================================
  // SOCKET CONNECTION
  // ==========================================

  useEffect(() => {
    loadOverview()

    const socket = io(API, {
      transports: ['websocket', 'polling'],
    })

    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))

    socket.on('initial_state', (data) => {
      setActivities(data.activities || [])
      setApprovals(data.approvals || [])
      setAnalysis(data.latestAnalysis || null)
    })

    socket.on('activity', (activity) => {
      setActivities((current) => [
        activity,
        ...current.filter((item) => item.id !== activity.id),
      ].slice(0, 30))
    })

    socket.on('analysis_updated', (data) => {
      setAnalysis(data)
    })

    socket.on('approval_updated', (updated) => {
      setApprovals((current) => {
        const exists = current.some(
          (item) => item.id === updated.id
        )

        return exists
          ? current.map((item) =>
              item.id === updated.id ? updated : item
            )
          : [updated, ...current]
      })
    })

    socket.on('dashboard_reset', () => {
      setAnalysis(null)
      setActivities([])
      setApprovals([])
      loadOverview()
    })

    return () => socket.disconnect()
  }, [loadOverview])

  // ==========================================
  // RUN DISRUPTION ANALYSIS
  // ==========================================

  const runDisruption = async (event) => {
    event.preventDefault()

    setLoading(true)
    setError('')
    setMessage(
      'Running disruption analysis across five specialist agents and the Recovery Coordinator...'
    )

    try {
      const response = await fetch(
        `${API}/api/sentinel/disruptions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            delayDays: Number(delayDays),
            shortageKg: Number(shortageKg),
            orderId: orderId.trim(),
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.message || 'Disruption analysis failed'
        )
      }

      setAnalysis(data.analysis || null)

      if (data.approvalBlocked) {
        setMessage(
          `Analysis completed for ${orderId}. Recovery blocked: ${
            data.message || 'Additional review is required.'
          }`
        )
      } else {
        setMessage(
          `Analysis completed for ${orderId}. Recovery recommendation submitted for human approval.`
        )
      }

      await loadOverview()
    } catch (err) {
      setError(err.message)
      setMessage('')
    } finally {
      setLoading(false)
    }
  }

  // ==========================================
  // HUMAN APPROVAL DECISION
  // ==========================================

  const decideApproval = async (id, decision) => {
    setBusyApproval(id)
    setError('')

    try {
      const response = await fetch(
        `${API}/api/approvals/${id}/decision`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ decision }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Decision failed')
      }

      setMessage(data.message)
      await loadOverview()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyApproval('')
    }
  }

  // ==========================================
  // RESET DEMO
  // ==========================================

  const resetDemo = async () => {
    if (
      !window.confirm(
        'Reset all demo activities, analyses and approvals?'
      )
    ) {
      return
    }

    try {
      const response = await fetch(
        `${API}/api/sentinel/reset`,
        { method: 'POST' }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Reset failed')
      }

      setMessage('Demo data reset successfully.')
      setError('')
      await loadOverview()
    } catch (err) {
      setError(err.message)
    }
  }

  // ==========================================
  // DERIVED DASHBOARD DATA
  // ==========================================

  const recommendation = analysis?.recommendation || {}

  const agentResults = Array.isArray(analysis?.agents)
    ? analysis.agents
    : []

  const coordination = analysis?.coordination || null

  const coordinationStatus =
    coordination?.status || 'NOT_AVAILABLE'

  const coordinatorReady =
    coordinationStatus === 'READY_FOR_HUMAN_APPROVAL'

  const coordinatorBlocked =
    coordinationStatus === 'BLOCKED'

  const recoverySteps = Array.isArray(
    coordination?.recovery_steps
  )
    ? coordination.recovery_steps
    : []

  const coordinatorBlockers = Array.isArray(
    coordination?.blockers
  )
    ? coordination.blockers
    : []

  const pendingCount = approvals.filter(
    (item) => item.status === 'PENDING'
  ).length

  const financeAgent = agentResults.find((agent) =>
    getAgentName(agent).includes('finance')
  )

  const procurementAgent = agentResults.find((agent) =>
    getAgentName(agent).includes('procurement')
  )

  const financeBudget = Number(
    financeAgent?.budget ??
    financeAgent?.budget_limit ??
    100000
  )

  const estimatedCost = Number(
    recommendation.estimated_cost ??
    financeAgent?.estimated_cost ??
    0
  )

  const supplierAvailable =
    Boolean(recommendation.supplier) &&
    recommendation.supplier !== 'No suitable supplier' &&
    procurementAgent?.status !== 'REVIEW'

  const financialReviewRequired =
    financeAgent?.within_budget !== true

  const budgetExceeded = Math.max(
    0,
    estimatedCost - financeBudget
  )

  const budgetPercentage =
    financeBudget > 0
      ? (estimatedCost / financeBudget) * 100
      : 0

  const approvalBlocked =
    Boolean(analysis) &&
    (
      !coordinatorReady ||
      !supplierAvailable ||
      financialReviewRequired
    )

  // ==========================================
  // AGENT TIMELINE DATA
  // ==========================================

  const agentTimeline = DEFAULT_AGENTS.map((agentName) => {
    const agent = agentResults.find((item) =>
      getAgentName(item).includes(
        agentName.split(' ')[0].toLowerCase()
      )
    )

    const decision = getAgentDecision(agent, recommendation)

    return {
      name: agentName,
      status: decision.status,
      detail: decision.detail,
    }
  })

  // ==========================================
  // DASHBOARD UI
  // ==========================================

  return (
    <main className="app-shell">

      {/* SIDEBAR */}

      <aside className="sidebar">

        <div className="brand">
          <div className="brand-mark">N</div>

          <div>
            <strong>NEXUS</strong>
            <span>SENTINEL</span>
          </div>
        </div>

        <div className="workspace-label">
          WORKSPACE
        </div>

        <nav className="navigation">
          <a className="nav-item active" href="#overview">
            <span>▦</span> Overview
          </a>

          <a className="nav-item" href="#agents">
            <span>◈</span> AI Agents
          </a>

          <a className="nav-item" href="#timeline">
            <span>◷</span> Decision Timeline
          </a>

          <a className="nav-item" href="#coordinator">
            <span>◎</span> Recovery Coordinator
          </a>

          <a className="nav-item" href="#ripple">
            <span>⌁</span> Ripple Effect
          </a>

          <a className="nav-item" href="#negotiation">
            <span>⇄</span> Negotiation
          </a>

          <a className="nav-item" href="#future-lab">
            <span>◎</span> Future Lab
          </a>

          <a className="nav-item" href="#governance">
            <span>◉</span> Financial Governance
          </a>

          <a className="nav-item" href="#approvals">
            <span>⬡</span> Action Passport
          </a>

          <a className="nav-item" href="#activity">
            <span>◷</span> Activity Feed
          </a>
        </nav>

        <div className="sidebar-bottom">

          <div className="system-status">
            <span
              className={`status-dot ${
                connected ? 'online' : 'offline'
              }`}
            />

            <div>
              <strong>
                {connected ? 'Live connection' : 'Connecting...'}
              </strong>

              <small>Backend · Port 5000</small>
            </div>
          </div>

          <div className="sidebar-footer">
            AUTONOMOUS OPERATIONS PLATFORM
          </div>

        </div>

      </aside>

      {/* MAIN DASHBOARD */}

      <section className="main-area">

        {/* TOPBAR */}

        <header className="topbar">

          <div>
            <div className="eyebrow">
              ENTERPRISE CONTROL CENTER
            </div>

            <h1>Operations Overview</h1>
          </div>

          <div className="topbar-right">

            <span
              className={`connection-pill ${
                connected ? 'connected' : ''
              }`}
            >
              <span className="status-dot" />
              {connected ? 'SYSTEM LIVE' : 'CONNECTING'}
            </span>

            <button
              className="button button-quiet"
              onClick={loadOverview}
            >
              ↻ Refresh
            </button>

          </div>

        </header>

        {/* NOTIFICATIONS */}

        {error && (
          <div className="notice error-notice">
            {error}
          </div>
        )}

        {message && (
          <div className="notice success-notice">
            {message}
          </div>
        )}

        {/* METRICS */}

        <section id="overview" className="metrics-grid">

          <article className="metric-card">
            <div className="metric-top">
              <span>Specialist agents</span>
              <span className="metric-icon">◈</span>
            </div>

            <strong>
              {overview?.metrics?.totalAgents ?? 5}
            </strong>

            <small>Coordinated AI workforce</small>
          </article>

          <article className="metric-card">
            <div className="metric-top">
              <span>Pending approvals</span>
              <span className="metric-icon amber">⬡</span>
            </div>

            <strong>
              {overview?.metrics?.pendingApprovals ?? pendingCount}
            </strong>

            <small>Awaiting human decision</small>
          </article>

          <article className="metric-card">
            <div className="metric-top">
              <span>Disruptions analyzed</span>
              <span className="metric-icon blue">⌁</span>
            </div>

            <strong>
              {overview?.metrics?.disruptionsAnalyzed ??
                (analysis ? 1 : 0)}
            </strong>

            <small>Latest analysis available</small>
          </article>

          <article className="metric-card">
            <div className="metric-top">
              <span>Platform status</span>
              <span className="metric-icon green">●</span>
            </div>

            <strong className="status-word">
              {overview?.status || 'Checking'}
            </strong>

            <small>Node.js + Python AI engine</small>
          </article>

        </section>

        {/* AI AGENTS */}

        <section id="agents" className="panel">

          <div className="section-heading">
            <div>
              <div className="eyebrow">
                MULTI-AGENT INTELLIGENCE
              </div>

              <h2>Specialist Agent Network</h2>
            </div>

            <span className="subtle-tag">
              5 AGENTS
            </span>
          </div>

          <div className="agents-grid">

            {DEFAULT_AGENTS.map((agent, index) => {
              const result = agentResults.find((item) =>
                getAgentName(item).includes(
                  agent.split(' ')[0].toLowerCase()
                )
              )

              const status =
                result?.status ||
                result?.decision ||
                (analysis ? 'ANALYZED' : 'STANDBY')

              const isReview =
                String(status).toUpperCase() === 'REVIEW'

              return (
                <article className="agent-card" key={agent}>

                  <div className={`agent-symbol symbol-${index}`}>
                    {['▤', '⇄', '↗', '₹', '⚙'][index]}
                  </div>

                  <div className="agent-info">
                    <strong>{agent}</strong>

                    <small>
                      {[
                        'Stock levels & shortages',
                        'Supplier sourcing & evaluation',
                        'Routes & delivery planning',
                        'Cost & budget assessment',
                        'Production & operations',
                      ][index]}
                    </small>
                  </div>

                  <span
                    className={`agent-status ${
                      analysis ? 'analyzed' : ''
                    } ${isReview ? 'review-status' : ''}`}
                  >
                    {String(status).toUpperCase()}
                  </span>

                </article>
              )
            })}

          </div>

        </section>

        {/* AGENT DECISION TIMELINE */}

        <section id="timeline" className="panel timeline-panel">

          <div className="section-heading">
            <div>
              <div className="eyebrow">
                MULTI-AGENT DECISION INTELLIGENCE
              </div>

              <h2>Agent Decision Timeline</h2>
            </div>

            <span className="subtle-tag">
              {analysis ? 'ANALYSIS RESULTS' : 'AWAITING ANALYSIS'}
            </span>
          </div>

          {!analysis ? (

            <div className="empty-state compact">
              <strong>Waiting for agent decisions</strong>

              <p>
                Run a disruption analysis to see how the five
                specialist agents evaluate operational recovery.
              </p>
            </div>

          ) : (

            <div className="decision-timeline">

              {agentTimeline.map((item, index) => {
                const isReview =
                  item.status === 'REVIEW'

                return (
                  <article className="timeline-item" key={item.name}>

                    <div className="timeline-marker-column">
                      <div
                        className={`timeline-marker ${
                          isReview ? 'timeline-marker-review' : ''
                        }`}
                      >
                        {isReview ? '!' : '✓'}
                      </div>

                      {index !== agentTimeline.length - 1 && (
                        <div className="timeline-connector" />
                      )}
                    </div>

                    <div className="timeline-content">

                      <div className="timeline-title-row">
                        <div>
                          <span className="timeline-step">
                            AGENT 0{index + 1}
                          </span>

                          <h3>{item.name}</h3>
                        </div>

                        <span
                          className={`timeline-status ${
                            isReview ? 'timeline-status-review' : ''
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <p>{item.detail}</p>

                    </div>

                  </article>
                )
              })}

            </div>

          )}

          <div className="timeline-footer">
            <span className="status-dot online" />
            Decisions displayed from the latest AI engine response
          </div>

        </section>

        {/* RECOVERY COORDINATOR */}

        <section id="coordinator" className="panel">

          <div className="section-heading">

            <div>
              <div className="eyebrow">
                AUTONOMOUS DECISION ORCHESTRATION
              </div>

              <h2>Recovery Coordinator</h2>
            </div>

            <span
              className={`governance-badge ${
                coordinatorReady
                  ? 'cleared'
                  : coordinatorBlocked
                    ? 'blocked'
                    : ''
              }`}
            >
              {coordinatorReady
                ? '● READY FOR HUMAN APPROVAL'
                : coordinatorBlocked
                  ? '● RECOVERY BLOCKED'
                  : '● AWAITING ANALYSIS'}
            </span>

          </div>

          {!coordination ? (

            <div className="empty-state compact">
              <strong>Recovery Coordinator awaiting analysis</strong>

              <p>
                Run a disruption scenario to see how the coordinator
                combines the decisions of all five specialist agents.
              </p>
            </div>

          ) : (

            <>

              <div className="governance-grid">

                <div className="governance-metric">
                  <small>Coordinator</small>

                  <strong>
                    {coordination.coordinator || 'NEXUS Coordinator'}
                  </strong>
                </div>

                <div className="governance-metric">
                  <small>Human approval required</small>

                  <strong>
                    {coordination.human_approval_required
                      ? 'YES'
                      : 'NO'}
                  </strong>
                </div>

                <div className="governance-metric">
                  <small>External action executed</small>

                  <strong>
                    {coordination.external_action_executed
                      ? 'YES'
                      : 'NO'}
                  </strong>
                </div>

              </div>

              <div
                className={`governance-decision ${
                  coordinatorReady
                    ? 'decision-cleared'
                    : 'decision-blocked'
                }`}
              >

                <div className="decision-icon">
                  {coordinatorReady ? '✓' : '!'}
                </div>

                <div className="decision-content">

                  <strong>
                    {coordinatorReady
                      ? 'Recovery plan passed coordinator checks'
                      : 'Recovery recommendation blocked'}
                  </strong>

                  <p>
                    {coordination.summary ||
                      'Coordinator decision received from the AI Engine.'}
                  </p>

                </div>

              </div>

              {/* RECOVERY STEPS */}

              <div className="coordinator-subsection">

                <h3>Coordinated Recovery Steps</h3>

                {recoverySteps.length === 0 ? (

                  <p className="muted-copy">
                    No recovery steps were returned.
                  </p>

                ) : (

                  <div className="recovery-step-list">

                    {recoverySteps.map((step, index) => {
                      const stepText =
                        typeof step === 'string'
                          ? step
                          : step?.action ||
                            step?.decision ||
                            step?.message ||
                            JSON.stringify(step)

                      return (
                        <article
                          className="recovery-step"
                          key={index}
                        >

                          <span className="recovery-step-number">
                            {String(index + 1).padStart(2, '0')}
                          </span>

                          <div>
                            <strong>
                              {typeof step === 'object'
                                ? step.agent || `Recovery step ${index + 1}`
                                : `Recovery step ${index + 1}`}
                            </strong>

                            <p>{stepText}</p>
                          </div>

                        </article>
                      )
                    })}

                  </div>

                )}

              </div>

              {/* BLOCKERS */}

              <div className="coordinator-subsection">

                <h3>Coordinator Blockers</h3>

                {coordinatorBlockers.length === 0 ? (

                  <div className="governance-decision decision-cleared">
                    <div className="decision-icon">✓</div>

                    <div className="decision-content">
                      <strong>No blockers reported</strong>

                      <p>
                        The coordinator did not report any blocking
                        conditions for this recovery recommendation.
                      </p>
                    </div>
                  </div>

                ) : (

                  <div className="coordinator-blockers">

                    {coordinatorBlockers.map((blocker, index) => (
                      <div
                        className="coordinator-blocker"
                        key={index}
                      >
                        <span>!</span>
                        {typeof blocker === 'string'
                          ? blocker
                          : readable(blocker)}
                      </div>
                    ))}

                  </div>

                )}

              </div>

              <div className="governance-note">
                Coordinator authorization is not a purchase execution.
                A human decision is still required before any external
                business action.
              </div>

            </>

          )}

        </section>

        {/* DISRUPTION + PROCUREMENT */}

        <section id="future-lab" className="content-grid">

          {/* DISRUPTION COMMAND CENTER */}

          <article className="panel scenario-panel">

            <div className="section-heading">
              <div>
                <div className="eyebrow">
                  SCENARIO SIMULATION
                </div>

                <h2>Disruption Command Center</h2>
              </div>

              <span className="live-tag">
                ● READY
              </span>
            </div>

            <p className="panel-description">
              Introduce an operational disruption and let the
              specialist agents analyze its impact and recommend
              a recovery action.
            </p>

            <form
              onSubmit={runDisruption}
              className="scenario-form"
            >

              <label>
                Customer order ID

                <input
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  required
                  maxLength={50}
                />
              </label>

              <div className="form-row">

                <label>
                  Supplier delay (days)

                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={delayDays}
                    onChange={(e) => setDelayDays(e.target.value)}
                    required
                  />
                </label>

                <label>
                  Material shortage (kg)

                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    step="1"
                    value={shortageKg}
                    onChange={(e) => setShortageKg(e.target.value)}
                    required
                  />
                </label>

              </div>

              <button
                className="button button-primary full-button"
                type="submit"
                disabled={loading}
              >
                {loading
                  ? '◌ Analyzing...'
                  : '✦ Run AI Disruption Analysis'}
              </button>

            </form>

            <div className="form-footnote">
              DEMO ENVIRONMENT · HUMAN APPROVAL REQUIRED
            </div>

          </article>

          {/* PROCUREMENT RECOMMENDATION */}

          <article
            id="negotiation"
            className="panel recommendation-panel"
          >

            <div className="section-heading">
              <div>
                <div className="eyebrow">
                  AGENT NEGOTIATION ENGINE
                </div>

                <h2>Procurement Recommendation</h2>
              </div>

              <span className="subtle-tag">
                AI INSIGHT
              </span>
            </div>

            {analysis ? (

              <>

                <div className="supplier-highlight">

                  <div className="supplier-icon">
                    ↗
                  </div>

                  <div>
                    <small>RECOMMENDED SUPPLIER</small>

                    <strong>
                      {recommendation.supplier ||
                        'Recommendation available'}
                    </strong>
                  </div>

                </div>

                <div className="recommendation-stats">

                  <div>
                    <small>Estimated cost</small>

                    <strong>
                      {formatCurrency(recommendation.estimated_cost)}
                    </strong>
                  </div>

                  <div>
                    <small>Lead time</small>

                    <strong>
                      {recommendation.lead_time_days ?? '—'} days
                    </strong>
                  </div>

                  <div>
                    <small>Order</small>

                    <strong>
                      {analysis.order_id || orderId}
                    </strong>
                  </div>

                </div>

                {approvalBlocked && (
                  <div className="governance-inline-warning">
                    <strong>⚠ Approval restricted</strong>

                    <p>
                      {coordinatorBlockers.length > 0
                        ? coordinatorBlockers.join(' ')
                        : 'Coordinator, financial or procurement checks require review.'}
                    </p>
                  </div>
                )}

                <p className="muted-copy">
                  This is an AI-generated recommendation for review.
                  No supplier purchase is executed by this prototype.
                </p>

              </>

            ) : (

              <div className="empty-state">
                <div className="empty-icon">⇄</div>

                <strong>
                  Awaiting negotiation analysis
                </strong>

                <p>
                  Run a disruption analysis to view the supplier
                  recommendation.
                </p>
              </div>

            )}

          </article>

        </section>

        {/* FINANCIAL GOVERNANCE */}

        <section
          id="governance"
          className="panel governance-panel"
        >

          <div className="section-heading">

            <div>
              <div className="eyebrow">
                AUTONOMOUS RISK CONTROL
              </div>

              <h2>Financial Governance</h2>
            </div>

            {analysis && (
              <span
                className={`governance-badge ${
                  financialReviewRequired
                    ? 'blocked'
                    : 'cleared'
                }`}
              >
                {financialReviewRequired
                  ? '● REVIEW REQUIRED'
                  : '● WITHIN BUDGET'}
              </span>
            )}

          </div>

          {!analysis ? (

            <div className="empty-state compact">
              <strong>Awaiting financial analysis</strong>

              <p>
                Financial risk, budget utilization and governance
                decisions will appear here after disruption analysis.
              </p>
            </div>

          ) : (

            <>

              <div className="governance-grid">

                <div className="governance-metric">
                  <small>Estimated procurement cost</small>

                  <strong>
                    {formatCurrency(estimatedCost)}
                  </strong>
                </div>

                <div className="governance-metric">
                  <small>Configured budget limit</small>

                  <strong>
                    {formatCurrency(financeBudget)}
                  </strong>
                </div>

                <div className="governance-metric">
                  <small>Budget overrun</small>

                  <strong
                    className={
                      financialReviewRequired ? 'risk-value' : ''
                    }
                  >
                    {formatCurrency(budgetExceeded)}
                  </strong>
                </div>

              </div>

              <div className="budget-heading">
                <span>Budget utilization</span>

                <strong>
                  {budgetPercentage.toFixed(1)}%
                </strong>
              </div>

              <div className="budget-track">
                <div
                  className={`budget-fill ${
                    financialReviewRequired ? 'over-budget' : ''
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(0, budgetPercentage)
                    )}%`,
                  }}
                />
              </div>

              <div
                className={`governance-decision ${
                  financialReviewRequired
                    ? 'decision-blocked'
                    : 'decision-cleared'
                }`}
              >

                <div className="decision-icon">
                  {financialReviewRequired ? '!' : '✓'}
                </div>

                <div className="decision-content">

                  <strong>
                    {financialReviewRequired
                      ? 'Human financial review required'
                      : 'Financial checks passed'}
                  </strong>

                  <p>
                    {financialReviewRequired
                      ? 'The finance agent has not confirmed that this recommendation is within budget. The recovery action must remain blocked until financial checks pass.'
                      : 'The finance agent confirmed that the estimated procurement cost is within the configured budget threshold.'}
                  </p>

                </div>

              </div>

            </>

          )}

        </section>

        {/* RIPPLE EFFECT */}

        <section id="ripple" className="panel">

          <div className="section-heading">
            <div>
              <div className="eyebrow">
                DEPENDENCY INTELLIGENCE
              </div>

              <h2>Ripple Effect Analysis</h2>
            </div>

            <span className="subtle-tag">
              SUPPLY CHAIN IMPACT
            </span>
          </div>

          {analysis ? (

            <div className="ripple-content">

              <div className="ripple-flow">

                {[
                  'Supplier',
                  'Raw Material',
                  'Warehouse',
                  'Production',
                  'Customer Order',
                ].map((node, index) => (

                  <div
                    className="ripple-node-wrap"
                    key={node}
                  >

                    <div
                      className={`ripple-node ${
                        index < 3 ? 'affected' : ''
                      }`}
                    >
                      <span>
                        {['▣', '▤', '▥', '⚙', '◎'][index]}
                      </span>

                      <strong>{node}</strong>
                    </div>

                    {index < 4 && (
                      <span className="ripple-arrow">
                        →
                      </span>
                    )}

                  </div>

                ))}

              </div>

              <pre className="data-output">
                {readable(analysis.ripple_effect)}
              </pre>

            </div>

          ) : (

            <div className="empty-state compact">
              <strong>No ripple analysis yet</strong>

              <p>
                Run a disruption to view the operational dependency
                impact.
              </p>
            </div>

          )}

        </section>

        {/* ACTION PASSPORT */}

        <section id="approvals" className="panel">

          <div className="section-heading">

            <div>
              <div className="eyebrow">
                HUMAN-IN-THE-LOOP GOVERNANCE
              </div>

              <h2>Action Passport</h2>
            </div>

            <span className="subtle-tag">
              {pendingCount} PENDING
            </span>

          </div>

          {approvals.length === 0 ? (

            <div className="empty-state compact">
              <strong>No approval requests</strong>

              <p>
                Recovery recommendations will appear here
                for human review.
              </p>
            </div>

          ) : (

            <div className="approval-list">

              {approvals.map((item) => (

                <article
                  className="approval-card"
                  key={item.id}
                >

                  <div className="approval-main">

                    <div className="approval-icon">
                      ⬡
                    </div>

                    <div>
                      <strong>{item.title}</strong>

                      <p>{item.recommendedAction}</p>

                      <small>
                        Order {item.orderId} ·{' '}
                        {new Date(
                          item.createdAt
                        ).toLocaleString()}
                      </small>
                    </div>

                  </div>

                  <div className="approval-right">

                    <strong>
                      {formatCurrency(item.estimatedCost)}
                    </strong>

                    <span
                      className={`approval-status ${
                        String(item.status).toLowerCase()
                      }`}
                    >
                      {item.status}
                    </span>

                    {item.status === 'PENDING' && (

                      <div className="approval-actions">

                        <button
                          className="button approve-button"
                          disabled={busyApproval === item.id}
                          onClick={() =>
                            decideApproval(item.id, 'approve')
                          }
                        >
                          Approve
                        </button>

                        <button
                          className="button reject-button"
                          disabled={busyApproval === item.id}
                          onClick={() =>
                            decideApproval(item.id, 'reject')
                          }
                        >
                          Reject
                        </button>

                      </div>

                    )}

                  </div>

                </article>

              ))}

            </div>

          )}

          <p className="governance-note">
            Approval records a human decision in this demo.
            It does not execute a real purchase or external
            business transaction.
          </p>

        </section>

        {/* LIVE ACTIVITY FEED */}

        <section id="activity" className="panel">

          <div className="section-heading">

            <div>
              <div className="eyebrow">
                SYSTEM EVENT STREAM
              </div>

              <h2>Live Activity Feed</h2>
            </div>

            <span
              className={`live-tag ${
                connected ? '' : 'offline-tag'
              }`}
            >
              ● {connected ? 'LIVE' : 'OFFLINE'}
            </span>

          </div>

          {activities.length === 0 ? (

            <div className="empty-state compact">
              <p>
                System activities will appear here as events occur.
              </p>
            </div>

          ) : (

            <div className="activity-list">

              {activities.map((activity) => (

                <div
                  className="activity-item"
                  key={activity.id}
                >

                  <span
                    className={`activity-dot ${
                      activity.type || 'info'
                    }`}
                  />

                  <div className="activity-message">

                    <strong>{activity.message}</strong>

                    <small>
                      {activity.timestamp
                        ? new Date(
                            activity.timestamp
                          ).toLocaleString()
                        : ''}
                    </small>

                  </div>

                </div>

              ))}

            </div>

          )}

        </section>

        {/* FOOTER */}

        <footer className="dashboard-footer">

          <span>
            NEXUS SENTINEL · AUTONOMOUS ENTERPRISE OPERATIONS
          </span>

          <button
            className="button button-quiet reset-button"
            onClick={resetDemo}
          >
            Reset demo data
          </button>

        </footer>

      </section>

    </main>
  )
}

export default App
