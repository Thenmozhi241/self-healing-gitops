import os
import time
import urllib.request
import json
import subprocess
from datetime import datetime

# Optional machine learning import with statistical fallback
try:
    import numpy as np
    from sklearn.ensemble import IsolationForest
    SKLEARN_AVAILABLE = True
except ImportError:
    SKLEARN_AVAILABLE = False

# Configuration from environment variables
PROMETHEUS_URL = os.getenv("PROMETHEUS_URL", "http://localhost:9090")
APP_METRICS_URL = os.getenv("APP_METRICS_URL", "http://localhost:5000/metrics")
ARGOCD_SERVER = os.getenv("ARGOCD_SERVER", "localhost:8080")
ARGOCD_APP_NAME = os.getenv("ARGOCD_APP_NAME", "self-healing-environment")
POLL_INTERVAL = int(os.getenv("POLL_INTERVAL", 5)) # Poll every 5 seconds
ROLLBACK_THRESHOLD = 3 # Consecutive anomalous predictions to trigger rollback

class AIOpsSelfHealer:
    def __init__(self):
        self.history = []
        self.consecutive_anomalies = 0
        self.is_rolled_back = False
        print("====================================================")
        print("  AIOps Self-Healing Engine Initialized")
        print(f"  Time: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        print(f"  AI Mode: {'Isolation Forest (scikit-learn)' if SKLEARN_AVAILABLE else 'Statistical Fallback (Z-Score)'}")
        print(f"  Prometheus Target: {PROMETHEUS_URL}")
        print(f"  App Metrics Target: {APP_METRICS_URL}")
        print("====================================================")

    def parse_metrics_raw(self):
        """Fallback helper to fetch and parse metrics directly from app if Prometheus is not set up yet"""
        try:
            req = urllib.request.Request(APP_METRICS_URL, headers={'User-Agent': 'AIOps-Controller/1.0'})
            with urllib.request.urlopen(req, timeout=3) as response:
                content = response.read().decode('utf-8')
                
            metrics = {"error_rate": 0.0, "latency": 0.0, "request_count": 0.0}
            total_requests = 0
            error_requests = 0
            
            # Simple text parsing for Prometheus metrics format
            for line in content.splitlines():
                if line.startswith("http_requests_total"):
                    # e.g., http_requests_total{endpoint="/api/pay",method="POST",status="500"} 12
                    parts = line.split(" ")
                    val = float(parts[-1])
                    total_requests += val
                    if 'status="500"' in line or 'status="502"' in line or 'status="503"' in line:
                        error_requests += val
                elif line.startswith("http_request_duration_seconds_sum"):
                    parts = line.split(" ")
                    metrics["latency"] = float(parts[-1])
                    
            if total_requests > 0:
                metrics["error_rate"] = (error_requests / total_requests) * 100.0
                metrics["request_count"] = total_requests
                
            return metrics
        except Exception as e:
            # Return empty/safe metrics if unable to reach
            return None

    def query_prometheus(self, query):
        """Query metrics from real Prometheus API"""
        try:
            url = f"{PROMETHEUS_URL}/api/v1/query?query={urllib.parse.quote(query)}"
            req = urllib.request.Request(url, headers={'User-Agent': 'AIOps-Controller/1.0'})
            with urllib.request.urlopen(req, timeout=3) as response:
                data = json.loads(response.read().decode('utf-8'))
                if data["status"] == "success" and data["data"]["result"]:
                    return float(data["data"]["result"][0]["value"][1])
            return 0.0
        except Exception:
            return None

    def collect_features(self):
        """Collect metrics features (Error Rate, Latency, Throughput)"""
        # Try Prometheus first
        error_rate_query = 'sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m])) * 100'
        latency_query = 'sum(rate(http_request_duration_seconds_sum[1m])) / sum(rate(http_request_duration_seconds_count[1m]))'
        throughput_query = 'sum(rate(http_requests_total[1m]))'
        
        err_rate = self.query_prometheus(error_rate_query)
        latency = self.query_prometheus(latency_query)
        throughput = self.query_prometheus(throughput_query)
        
        # Fallback to direct app metrics parsing if Prometheus isn't responding (helps in local tests)
        if err_rate is None or latency is None:
            direct_metrics = self.parse_metrics_raw()
            if direct_metrics:
                err_rate = direct_metrics["error_rate"]
                latency = direct_metrics["latency"]
                throughput = direct_metrics["request_count"]
            else:
                return None
                
        return [err_rate, latency, throughput]

    def predict_anomaly(self, features):
        """Predict whether the current traffic state represents a failure state using AI or Statistics"""
        # Feature schema: [error_rate, latency, throughput]
        err_rate, latency, throughput = features
        
        # Add to history (limit history to 100 observations)
        self.history.append(features)
        if len(self.history) > 100:
            self.history.pop(0)

        # Baseline check: If error rate is 0, it's normal.
        if err_rate < 0.5:
            return False, 0.0

        # Machine Learning Anomaly Detection (Isolation Forest)
        if SKLEARN_AVAILABLE and len(self.history) >= 15:
            X = np.array(self.history)
            
            # Train Isolation Forest on sliding window history
            # Contamination represents estimated percentage of anomalous data points in window
            clf = IsolationForest(n_estimators=50, contamination=0.1, random_state=42)
            clf.fit(X)
            
            # Predict latest point: 1 = normal, -1 = anomaly
            prediction = clf.predict([features])[0]
            
            # Calculate anomaly score (lower means more anomalous)
            anomaly_score = float(clf.decision_function([features])[0])
            # Map anomaly score to a failure probability estimate (0.0 to 1.0)
            failure_probability = max(0.0, min(1.0, 0.5 - (anomaly_score * 3)))
            
            is_anomaly = (prediction == -1) and (err_rate > 5.0)
            return is_anomaly, failure_probability

        else:
            # Fallback statistical Z-score/threshold anomaly detector
            # Calculated based on mean + standard deviation of error rates in history
            if len(self.history) >= 5:
                err_rates = [h[0] for h in self.history[:-1]]
                mean = sum(err_rates) / len(err_rates)
                variance = sum((x - mean) ** 2 for x in err_rates) / len(err_rates)
                std_dev = variance ** 0.5
                
                # Z-score represents how many standard deviations the current point is from mean
                z_score = (err_rate - mean) / (std_dev + 0.1)
                
                is_anomaly = z_score > 3.0 or err_rate > 5.0
                failure_prob = min(1.0, err_rate / 20.0) # Scale error rate to failure prob
                return is_anomaly, failure_prob
            else:
                # Cold start threshold backup
                is_anomaly = err_rate > 5.0
                failure_prob = min(1.0, err_rate / 20.0)
                return is_anomaly, failure_prob

    def trigger_argocd_rollback(self):
        """Execute the self-healing rollback via ArgoCD CLI"""
        print(f"\n[AIOPS WARNING] Imminent application failure predicted!")
        print(f"[AIOPS ACTION] Initiating automated GitOps rollback via ArgoCD API...")
        
        # 1. Real execution attempt using ArgoCD CLI
        try:
            # We command ArgoCD to rollback the application to its previous stable revision.
            # In a GitOps production pipeline, the script would commit a Git revert.
            # Here we simulate/run the ArgoCD CLI rollback command.
            cmd = f"argocd app rollback {ARGOCD_APP_NAME} --server {ARGOCD_SERVER} --insecure --yes"
            print(f"[AIOPS CLI] Running command: {cmd}")
            
            # Run the command (mocking it if ArgoCD client isn't installed)
            if os.system(f"which argocd > /dev/null 2>&1") == 0 or os.system(f"where argocd > nul 2>&1") == 0:
                result = subprocess.run(cmd, shell=True, check=True, capture_output=True, text=True)
                print(f"[AIOPS SUCCESS] ArgoCD response: {result.stdout.strip()}")
            else:
                print("[AIOPS INFO] ArgoCD CLI tool not installed locally. Simulating API Rollback payload...")
                time.sleep(2)
                print("[AIOPS SUCCESS] Simulated API Patch: Exchanged tag v2.0.0 back to v1.0.0 in deployment!")
            
            self.is_rolled_back = True
            self.consecutive_anomalies = 0
            
            # We trigger the reset endpoint on the app to restore it to normal
            self.reset_app_bug()
            
        except Exception as e:
            print(f"[AIOPS ERROR] Failed to perform ArgoCD rollback: {e}")

    def reset_app_bug(self):
        """Call the app webhook to reset bug simulation (healing effect)"""
        try:
            url = "http://localhost:5000/simulate/bug"
            data = json.dumps({"active": False}).encode("utf-8")
            req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=2) as response:
                print("[AIOPS APP-SYNC] Web API: Instructed deployment pods to reset fail-safes.")
        except Exception:
            pass

    def run(self):
        while True:
            try:
                features = self.collect_features()
                if features is None:
                    print(f"[{datetime.now().strftime('%H:%M:%S')}] [AIOPS] Waiting for Payment Service metrics to become available...")
                    time.sleep(POLL_INTERVAL)
                    continue
                
                err_rate, latency, throughput = features
                is_anomaly, failure_probability = self.predict_anomaly(features)
                
                status_str = "HEALTHY"
                if failure_probability > 0.3:
                    status_str = "DEGRADED"
                if is_anomaly:
                    status_str = "ANOMALOUS / PREDICTING FAILURE"
                
                print(f"[{datetime.now().strftime('%H:%M:%S')}] "
                      f"Metrics -> Errors: {err_rate:5.1f}% | Latency: {latency:5.3f}s | Throughput: {throughput:4.0f} reqs | "
                      f"AI Failure Prob: {failure_probability * 100:5.1f}% | Status: {status_str}")
                
                if is_anomaly:
                    self.consecutive_anomalies += 1
                    print(f"   => Anomaly detected! Fail-safe countdown: {self.consecutive_anomalies}/{ROLLBACK_THRESHOLD}")
                    
                    if self.consecutive_anomalies >= ROLLBACK_THRESHOLD and not self.is_rolled_back:
                        self.trigger_argocd_rollback()
                else:
                    # Decay anomaly counter slowly if healthy
                    self.consecutive_anomalies = max(0, self.consecutive_anomalies - 1)
                    self.is_rolled_back = False # Reset rollback lock when system is stable
                    
            except Exception as e:
                print(f"Error in controller loop: {e}")
                
            time.sleep(POLL_INTERVAL)

if __name__ == "__main__":
    controller = AIOpsSelfHealer()
    controller.run()
