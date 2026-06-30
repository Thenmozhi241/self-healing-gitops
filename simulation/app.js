// State variables
let currentVersion = 'v1.0.0';
let trafficRate = 20;
let bugInjected = false;
let aiActive = true;
let isRollingBack = false;
let rollbackCounter = 0;
const ROLLBACK_THRESHOLD = 3; // Trigger after 3 consecutive seconds of anomaly

// Chart instances
let metricsChartInstance;
let anomalyChartInstance;
let chartTimeLabels = [];
let trafficData = [];
let errorRateData = [];
let aiScoreData = [];

// Initialize Dashboard
document.addEventListener("DOMContentLoaded", () => {
  initCharts();
  startSimulationLoop();
  
  // Set up traffic slider listener
  const slider = document.getElementById("traffic-slider");
  slider.addEventListener("input", (e) => {
    trafficRate = parseInt(e.target.value);
    document.getElementById("traffic-val").innerText = trafficRate;
    document.getElementById("traffic-rate").innerText = `${trafficRate} req/s`;
    
    if (trafficRate > 0) {
      document.getElementById("node-users").classList.add("active");
      document.getElementById("wire-users-app").classList.add("active");
    } else {
      document.getElementById("node-users").classList.remove("active");
      document.getElementById("wire-users-app").classList.remove("active");
    }
  });

  // Log system initialization
  addLog('argo', 'System controller loaded. Target GitOps repository: self-healing-gitops.git');
  addLog('prom', 'Prometheus server ready. Target application: http://payment-service.production:80/metrics');
  addLog('ai', 'AIOps Anomaly Detector monitoring active. Model loaded: IsolationForest (trained on stable v1.0.0 telemetry)');
  addLog('app', 'Payment API v1.0.0 launched. 3 replicas active in production namespace.');
});

// Initialize Chart.js
function initCharts() {
  const metricsCtx = document.getElementById('metricsChart').getContext('2d');
  const anomalyCtx = document.getElementById('anomalyChart').getContext('2d');

  // Pre-populate time labels
  for (let i = 20; i >= 0; i--) {
    chartTimeLabels.push(`-${i}s`);
    trafficData.push(0);
    errorRateData.push(0);
    aiScoreData.push(0);
  }

  // Chart 1: Traffic & Errors
  metricsChartInstance = new Chart(metricsCtx, {
    type: 'line',
    data: {
      labels: chartTimeLabels,
      datasets: [
        {
          label: 'Request Rate (req/s)',
          data: trafficData,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          borderWidth: 2,
          tension: 0.3,
          fill: true,
          yAxisID: 'y'
        },
        {
          label: 'HTTP 5xx Error Rate (%)',
          data: errorRateData,
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          borderWidth: 2,
          tension: 0.3,
          fill: true,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: '#9ca3af', font: { family: 'Outfit', size: 11 } }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.03)' },
          ticks: { color: '#6b7280' }
        },
        y: {
          type: 'linear',
          display: true,
          position: 'left',
          grid: { color: 'rgba(255,255,255,0.03)' },
          ticks: { color: '#6b7280' },
          min: 0,
          max: 100
        },
        y1: {
          type: 'linear',
          display: true,
          position: 'right',
          grid: { drawOnChartArea: false },
          ticks: { color: '#6b7280' },
          min: 0,
          max: 100
        }
      }
    }
  });

  // Chart 2: AI Anomaly Score
  anomalyChartInstance = new Chart(anomalyCtx, {
    type: 'line',
    data: {
      labels: chartTimeLabels,
      datasets: [
        {
          label: 'AI Failure Probability (%)',
          data: aiScoreData,
          borderColor: '#8b5cf6',
          backgroundColor: 'rgba(139, 92, 246, 0.1)',
          borderWidth: 2,
          tension: 0.3,
          fill: true
        },
        {
          label: 'Rollback Threshold (75%)',
          data: Array(21).fill(75),
          borderColor: 'rgba(239, 68, 68, 0.4)',
          borderDash: [5, 5],
          borderWidth: 1.5,
          fill: false,
          pointStyle: 'none',
          pointRadius: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: '#9ca3af', font: { family: 'Outfit', size: 11 } }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.03)' },
          ticks: { color: '#6b7280' }
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.03)' },
          ticks: { color: '#6b7280' },
          min: 0,
          max: 100
        }
      }
    }
  });
}

// Deploy Version Actions
function deployVersion(version) {
  if (isRollingBack) return;
  
  currentVersion = version;
  
  if (version === 'v1.0.0') {
    document.getElementById("btn-deploy-v1").classList.add("active");
    document.getElementById("btn-deploy-v2").classList.remove("active");
    document.getElementById("app-ver-badge").innerText = 'v1.0.0';
    document.getElementById("app-ver-badge").classList.remove("warning");
    
    // Automatically resolve bug when v1.0.0 is deployed
    bugInjected = false;
    document.getElementById("bug-toggle").checked = false;
    
    addLog('argo', `Git commit detected: Deploy stable release ${version}. Synchronizing...`);
    addLog('argo', `Synced successfully. 3 Pods running ${version}.`);
  } else {
    document.getElementById("btn-deploy-v2").classList.add("active");
    document.getElementById("btn-deploy-v1").classList.remove("active");
    document.getElementById("app-ver-badge").innerText = 'v2.0.0';
    document.getElementById("app-ver-badge").classList.add("warning");
    
    addLog('argo', `Git commit detected: Upgrading cluster deployment to version ${version}...`);
    addLog('app', `Terminating pods running v1.0.0...`);
    addLog('app', `Starting payment-api deployment pods running ${version}...`);
    setTimeout(() => {
      addLog('argo', `Sync complete: App v2.0.0 fully deployed in production.`);
    }, 1200);
  }
}

// Bug Toggle
function toggleBugInject() {
  if (currentVersion === 'v1.0.0' && document.getElementById("bug-toggle").checked) {
    addLog('app', 'Warning: Bug simulation turned on, but running stable version v1.0.0 (Bug-free). No errors generated.', 'warning');
  }
  bugInjected = document.getElementById("bug-toggle").checked;
  if (bugInjected && currentVersion === 'v2.0.0') {
    addLog('app', 'Bug Injected: Simulating database connection lockups in Payment API endpoint "/api/pay".', 'error');
  } else {
    addLog('app', 'Bug injection disabled. Healing database connection pool.');
  }
}

// Manual Rollback Trigger
function triggerManualRollback() {
  if (isRollingBack) return;
  addLog('argo', 'MANUAL OVERRIDE: Rollback command issued by administrator.', 'warning');
  executeRollback();
}

// Reset Sim
function resetSimulation() {
  currentVersion = 'v1.0.0';
  trafficRate = 20;
  bugInjected = false;
  isRollingBack = false;
  rollbackCounter = 0;
  
  document.getElementById("btn-deploy-v1").classList.add("active");
  document.getElementById("btn-deploy-v2").classList.remove("active");
  document.getElementById("app-ver-badge").innerText = 'v1.0.0';
  document.getElementById("app-ver-badge").classList.remove("warning");
  document.getElementById("bug-toggle").checked = false;
  document.getElementById("traffic-slider").value = 20;
  document.getElementById("traffic-val").innerText = 20;
  document.getElementById("traffic-rate").innerText = '20 req/s';
  document.getElementById("ai-active-toggle").checked = true;
  
  clearConsole();
  addLog('argo', 'Simulation environment reset complete.');
  addLog('app', 'System running stable v1.0.0.');
}

// Rollback Logic
function executeRollback() {
  isRollingBack = true;
  rollbackCounter = 0;
  
  addLog('ai', 'AI Predictor critical event: Automated self-healing trigger invoked!', 'error');
  addLog('argo', 'AIOps rollback trigger received. Reverting deployment state target to revision 1 (v1.0.0)...', 'warning');
  
  // Set UI nodes to rolling back states
  document.getElementById("system-status").className = "system-status-badge recovering";
  document.getElementById("system-status").querySelector(".status-text").innerText = "ROLLING BACK STATE...";
  document.getElementById("system-status").querySelector(".status-dot").className = "status-dot orange";
  
  document.getElementById("node-argo").classList.add("active");
  document.getElementById("argo-led").className = "led-indicator orange";
  document.getElementById("argo-sync-status").innerText = "Rolling Back...";
  
  // Activate reverse wire pulses representing rollback execution
  document.getElementById("wire-ai-argo").querySelector(".pulse-backwards").classList.add("active");
  document.getElementById("wire-argo-app").querySelector(".pulse-backwards").classList.add("active");
  
  setTimeout(() => {
    // Revert target deployment version
    currentVersion = 'v1.0.0';
    bugInjected = false;
    document.getElementById("bug-toggle").checked = false;
    document.getElementById("btn-deploy-v1").classList.add("active");
    document.getElementById("btn-deploy-v2").classList.remove("active");
    document.getElementById("app-ver-badge").innerText = 'v1.0.0';
    document.getElementById("app-ver-badge").classList.remove("warning");
    
    addLog('argo', 'ArgoCD Sync Completed: Re-applied Deployment configuration file (v1.0.0).', 'success');
    addLog('app', 'Kubernetes API: Rolling update triggered. Terminating v2.0.0 pods, spawning v1.0.0 pods.', 'warning');
  }, 1500);

  setTimeout(() => {
    isRollingBack = false;
    addLog('app', 'All pods ready. Application traffic returned to stable Version 1.0.0.', 'success');
    addLog('ai', 'AIOps Engine: Telemetry levels normalized. System status: HEALTHY.', 'success');
    
    // Deactivate reverse wires
    document.getElementById("wire-ai-argo").querySelector(".pulse-backwards").classList.remove("active");
    document.getElementById("wire-argo-app").querySelector(".pulse-backwards").classList.remove("active");
  }, 3500);
}

// Logging Helper
function addLog(source, message, type = 'normal') {
  const consoleEl = document.getElementById("log-console");
  const row = document.createElement("div");
  row.className = `log-row`;
  
  const timeStr = new Date().toLocaleTimeString();
  
  let sourceLabel = '';
  let sourceClass = '';
  switch(source) {
    case 'app':
      sourceLabel = '[APP-POD]';
      sourceClass = 'src-app';
      break;
    case 'prom':
      sourceLabel = '[PROMETHEUS]';
      sourceClass = 'src-prom';
      break;
    case 'ai':
      sourceLabel = '[AIOPS-ENGINE]';
      sourceClass = 'src-ai';
      break;
    case 'argo':
      sourceLabel = '[ARGOCD]';
      sourceClass = 'src-argo';
      break;
  }
  
  let msgClass = '';
  if (type === 'error') msgClass = 'error';
  else if (type === 'warning') msgClass = 'warning';
  else if (type === 'success') msgClass = 'success';
  
  row.innerHTML = `
    <span class="log-time">${timeStr}</span>
    <span class="log-source ${sourceClass}">${sourceLabel}</span>
    <span class="log-msg ${msgClass}">${message}</span>
  `;
  
  consoleEl.appendChild(row);
  consoleEl.scrollTop = consoleEl.scrollHeight;
  
  // Prune logs
  while (consoleEl.children.length > 50) {
    consoleEl.removeChild(consoleEl.firstChild);
  }
}

function clearConsole() {
  document.getElementById("log-console").innerHTML = '';
}

// Main Simulation Runner
function startSimulationLoop() {
  setInterval(() => {
    let currentErrors = 0;
    let currentAiScore = 0;
    
    // Calculate values based on current environment state
    if (trafficRate > 0) {
      if (currentVersion === 'v2.0.0' && bugInjected) {
        // High error rate and AI score spike
        currentErrors = Math.floor(65 + Math.random() * 20); // 65-85% errors
        currentAiScore = Math.min(100, Math.max(0, 85 + Math.floor(Math.random() * 15))); // 85-100% fail prob
      } else {
        // Healthy system state
        currentErrors = 0;
        currentAiScore = Math.max(1, Math.floor(2 + Math.random() * 5)); // 2-7% normal fluctuation
      }
    } else {
      currentErrors = 0;
      currentAiScore = 0;
    }
    
    // UI state indicator configurations
    updateUIElements(currentErrors, currentAiScore);
    
    // Auto Rollback triggering mechanism
    if (aiActive && !isRollingBack && currentVersion === 'v2.0.0' && bugInjected) {
      if (currentAiScore >= 75) {
        rollbackCounter++;
        addLog('ai', `Isolation Forest detected traffic anomaly. Imminent failure indicator: ${currentAiScore}%. Auto-healing timeout: ${rollbackCounter}/${ROLLBACK_THRESHOLD}`, 'warning');
        
        if (rollbackCounter >= ROLLBACK_THRESHOLD) {
          executeRollback();
        }
      }
    } else if (!isRollingBack) {
      rollbackCounter = 0;
    }
    
    // Generate periodic logs for telemetry visualization
    generateTelemetryLogs(currentErrors, currentAiScore);
    
    // Push new data points to charts and refresh
    updateCharts(currentErrors, currentAiScore);
    
  }, 1000);
}

// Update UI Indicators
function updateUIElements(errors, aiScore) {
  if (isRollingBack) return; // Keep rollback states
  
  const systemBadge = document.getElementById("system-status");
  const statusDot = systemBadge.querySelector(".status-dot");
  const statusText = systemBadge.querySelector(".status-text");
  
  const appLED = document.getElementById("app-led");
  const promLED = document.getElementById("prom-led");
  const aiLED = document.getElementById("ai-led");
  const argoLED = document.getElementById("argo-led");
  
  const appNode = document.getElementById("node-app");
  const promNode = document.getElementById("node-prom");
  const aiNode = document.getElementById("node-ai");
  const argoNode = document.getElementById("node-argo");
  
  const appPodsStatus = document.getElementById("app-pods-status");
  const promMetricValue = document.getElementById("prom-metric-value");
  const aiPredictionLabel = document.getElementById("ai-prediction-label");
  const argoSyncStatus = document.getElementById("argo-sync-status");
  
  // Wires
  const wireUsersApp = document.getElementById("wire-users-app");
  const wireAppProm = document.getElementById("wire-app-prom");
  const wirePromAi = document.getElementById("wire-prom-ai");
  
  if (trafficRate > 0) {
    wireUsersApp.classList.add("active");
    wireAppProm.classList.add("active");
    wirePromAi.classList.add("active");
    
    if (errors > 5) {
      wireAppProm.className = "wire active warning";
      wirePromAi.className = "wire active warning";
    } else {
      wireAppProm.className = "wire active";
      wirePromAi.className = "wire active";
    }
  } else {
    wireUsersApp.classList.remove("active");
    wireAppProm.classList.remove("active");
    wirePromAi.classList.remove("active");
  }

  // System Badges & LEDs
  if (errors > 5) {
    // Anomaly State
    systemBadge.className = "system-status-badge warning";
    statusDot.className = "status-dot red";
    statusText.innerText = "CRITICAL FAILURES DETECTED";
    
    appLED.className = "led-indicator red";
    appNode.className = "topo-node failing";
    appPodsStatus.innerText = "Degraded Latency";
    
    promLED.className = "led-indicator red";
    promNode.classList.add("active");
    promMetricValue.innerText = `Errors: ${errors}%`;
    
    aiLED.className = "led-indicator red";
    aiNode.classList.add("active");
    aiPredictionLabel.innerText = `Failure Risk: ${aiScore}%`;
    
    argoLED.className = "led-indicator green";
    argoNode.classList.remove("active");
    argoSyncStatus.innerText = "Synced (v2.0.0)";
    
  } else {
    // Normal Healthy State
    systemBadge.className = "system-status-badge";
    statusDot.className = "status-dot green";
    statusText.innerText = "SYSTEM HEALTHY";
    
    appLED.className = "led-indicator green";
    appNode.className = "topo-node active";
    appPodsStatus.innerText = "3/3 Pods Ready";
    
    promLED.className = "led-indicator green";
    promNode.classList.remove("active");
    promMetricValue.innerText = "Errors: 0.0%";
    
    aiLED.className = "led-indicator green";
    aiNode.classList.remove("active");
    aiPredictionLabel.innerText = `System Stable (${aiScore}%)`;
    
    argoLED.className = "led-indicator green";
    argoNode.classList.remove("active");
    argoSyncStatus.innerText = `Synced (${currentVersion})`;
  }
}

// Generate Logs
let logsTimer = 0;
function generateTelemetryLogs(errors, aiScore) {
  logsTimer++;
  if (trafficRate === 0) {
    if (logsTimer % 5 === 0) {
      addLog('app', 'Idle state. Listening for network requests on port 5000.');
    }
    return;
  }
  
  // App HTTP logs
  if (errors > 0) {
    addLog('app', `POST /api/pay - HTTP 500 Internal Server Error (Database gateway timeout after 1.2s)`, 'error');
  } else if (logsTimer % 3 === 0) {
    addLog('app', `POST /api/pay - HTTP 200 OK (Txn successful. Duration: 120ms)`);
  }
  
  // Prometheus metrics scraping
  if (logsTimer % 4 === 0) {
    if (errors > 0) {
      addLog('prom', `Metric http_requests_total {status="500"} spiking. 1m rate = ${errors}%. Alert HighHttpErrorRate triggered!`, 'warning');
    } else {
      addLog('prom', `Metric http_requests_total {status="200"} stable. 1m rate = 0.00%`);
    }
  }
  
  // AI Predictor evaluating telemetry
  if (logsTimer % 5 === 0) {
    if (aiScore >= 75) {
      addLog('ai', `Anomaly Detected! Features [Errors: ${errors}%, Latency: High]. Isolation Forest anomaly score: -0.42.`, 'error');
    } else {
      addLog('ai', `Inference normal. Features [Errors: 0%, Latency: Normal]. Isolation Forest anomaly score: 0.18.`);
    }
  }
}

// Push data to charts
function updateCharts(errors, aiScore) {
  // Update data arrays
  trafficData.push(trafficRate);
  errorRateData.push(errors);
  aiScoreData.push(aiScore);
  
  // Shift out old elements
  trafficData.shift();
  errorRateData.shift();
  aiScoreData.shift();
  
  // Update charts
  metricsChartInstance.update('none'); // Update without transition for performance
  anomalyChartInstance.update('none');
}
