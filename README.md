# Autonomous Self-Healing Environment (GitOps & AIOps)

This project implements an autonomous self-healing environment for containerized microservices. The system uses AIOps (Artificial Intelligence for IT Operations) to monitor application metrics, predict imminent failures, and automatically trigger an ArgoCD GitOps rollback when error rates or traffic anomalies exceed predefined thresholds.

---

## Architecture Overview

```
User Opens Website
       ↓
Application Version 2 (Buggy Release)
       ↓
HTTP 500 Errors Increase & Latency Spikes
       ↓
Prometheus Scrapes Metrics & Alertmanager Triggers
       ↓
AIOps Controller (Isolation Forest AI Model) Predicts Failure
       ↓
Rollback Signal Sent to ArgoCD (GitOps Controller)
       ↓
ArgoCD Deploys Stable Version 1
       ↓
HTTP Errors Return to 0% -> Users Happy!
```

---

## Project Structure

*   **`simulation/`**: An interactive, high-fidelity browser dashboard demonstrating the complete loop visually with real-time charts and simulated logs.
*   **`k8s/`**: Production-grade Kubernetes manifests, including Application deployments (v1 and v2), Services, Prometheus Alerting Rules, and ArgoCD application tracking resources.
*   **`app/`**: The microservice source code (Flask) with an endpoint to simulate database latency/failure and built-in Prometheus metrics export.
*   **`aiops/`**: The AIOps monitoring daemon script that polls metrics, trains an Isolation Forest anomaly classifier, and triggers the rollback commands.

---

## Quick Start: Run the Interactive Simulation

To see the system work instantly without configuring a Kubernetes cluster locally, open the premium interactive simulation dashboard.

1.  Navigate to the `simulation/` directory.
2.  Open [index.html](file:///C:/Users/user/.gemini/antigravity/scratch/self-healing-aiops/simulation/index.html) in any modern web browser.
3.  **Perform the Simulation Workflow**:
    *   **Step 1**: Use the slider to increase **Traffic Load** (e.g., 40 req/s). Observe healthy green indicators and a stable traffic graph.
    *   **Step 2**: Click **Deploy Version 2.0.0 (Buggy)** in the Control Center. The App node upgrades, but metrics remain healthy.
    *   **Step 3**: Toggle **Inject Payment Database Lockup**. 
    *   **Step 4**: Watch the telemetry! HTTP 500 Errors spike, the Prometheus node turns red, and the AI Failure Probability rises past the 75% threshold.
    *   **Step 5**: After 3 seconds of sustained alert, the **AIOps Controller triggers an automated ArgoCD rollback**.
    *   **Step 6**: ArgoCD rolls back the deployment to v1.0.0, the bug resets, metrics stabilize back to 0% errors, and the system restores itself to health automatically.

---

## Running the Real Code Locally (Python Test)

To test the actual Python application and the AI prediction engine running locally on your machine:

### Prerequisites
Make sure you have Python 3 installed. Install the required dependencies:
```bash
pip install flask prometheus_client scikit-learn numpy
```
*(Note: If you run without installing `scikit-learn` or `numpy`, the controller will automatically fall back to a statistical Z-Score anomaly calculation).*

### Step 1: Start the Web Application
Run the Flask microservice simulating the payment API:
```bash
# In Terminal 1
cd app
python app.py
```
*   The application starts on `http://localhost:5000`.
*   Metrics are exposed on `http://localhost:5000/metrics`.

### Step 2: Start the AIOps Controller
Start the AI-powered rollback controller daemon:
```bash
# In Terminal 2
cd aiops
python aiops_controller.py
```
*   The controller will start polling the app metrics every 5 seconds.
*   It begins collecting normal behavior baselines.

### Step 3: Simulate Traffic & Inject Bug
1.  Generate mock requests to the app (Optional - you can use a tool like `curl` or browser requests to `http://localhost:5000/api/pay`).
2.  Trigger the bug v2 state in the app:
    ```bash
    curl -X POST http://localhost:5000/simulate/bug -H "Content-Type: application/json" -d '{"active": true}'
    ```
3.  Look at the **AIOps Controller console**. You will see:
    *   The error rate rise to 75%+.
    *   The Isolation Forest/Z-Score engine identify the anomaly.
    *   The failure probability exceed limits and countdown.
    *   After 3 cycles, it executes the rollback webhook to self-heal.

---

## Deploying to Production Kubernetes & ArgoCD

To deploy this setup on a Kubernetes cluster (e.g. Minikube, Kind, or a cloud-managed EKS/GKE cluster):

### Step 1: Set up ArgoCD & Prometheus Operators
1.  **Install ArgoCD**:
    ```bash
    kubectl create namespace argocd
    kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
    ```
2.  **Install Prometheus (kube-prometheus-stack)**:
    ```bash
    helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
    helm repo update
    helm install prometheus prometheus-community/kube-prometheus-stack --namespace monitoring --create-namespace
    ```

### Step 2: Apply the Configurations
1.  Apply the Kubernetes Service and initial Deployment:
    ```bash
    kubectl apply -f k8s/service.yaml
    kubectl apply -f k8s/deployment.yaml
    ```
2.  Apply the Prometheus Rule to track error rates:
    ```bash
    kubectl apply -f k8s/prometheus-rules.yaml
    ```
3.  Register the application in ArgoCD:
    ```bash
    kubectl apply -f k8s/argocd-app.yaml
    ```

### Step 3: Run the AIOps Controller in-cluster
1.  Package `aiops/aiops_controller.py` into a Docker image.
2.  Deploy the controller as a Kubernetes Deployment in the cluster.
3.  Configure environment variables:
    *   `PROMETHEUS_URL`: `http://prometheus-operated.monitoring.svc.cluster.local:9090`
    *   `ARGOCD_SERVER`: `argocd-server.argocd.svc.cluster.local`
    *   `ARGOCD_APP_NAME`: `self-healing-environment`
4.  Ensure the controller's ServiceAccount has the necessary RBAC permissions to patch Kubernetes deployments or execute ArgoCD API calls.
